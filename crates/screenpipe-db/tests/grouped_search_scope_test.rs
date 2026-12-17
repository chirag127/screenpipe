// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use screenpipe_db::{DatabaseManager, Order, SearchMatchGroup};
use std::{sync::Arc, time::Duration};

async fn database(root: &tempfile::TempDir, hybrid: bool, readers: u32) -> DatabaseManager {
    let config = screenpipe_config::DbConfig {
        read_pool_min: 1,
        read_pool_max: readers,
        ..Default::default()
    };
    if hybrid {
        DatabaseManager::new_hybrid(root.path(), config, Default::default())
            .await
            .unwrap()
    } else {
        DatabaseManager::new(root.path().join("db.sqlite").to_str().unwrap(), config)
            .await
            .unwrap()
    }
}

fn ids(groups: &[SearchMatchGroup]) -> Vec<i64> {
    groups.iter().map(|g| g.representative.frame_id).collect()
}

#[tokio::test]
async fn scoped_recall_survives_more_than_5000_better_global_matches() {
    for hybrid in [false, true] {
        let root = tempfile::tempdir().unwrap();
        let db = database(&root, hybrid, 2).await;
        // Higher-ranked matches fall outside either the app or the day (not
        // merely their intersection). All writes use the coordinated writer.
        db.execute_raw_sql_write(
            "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5100)
             INSERT INTO frames(id,timestamp,device_name,app_name,window_name,browser_url,full_text)
             SELECT i,CASE WHEN i%2=0 THEN '2026-12-01T12:00:00+00:00' ELSE '2026-12-05T12:00:00+00:00' END,
                    'monitor',CASE WHEN i%2=0 THEN 'Scoped' ELSE 'Other' END,'needle','','needle needle needle'
             FROM n;
             INSERT INTO frames(id,timestamp,device_name,app_name,browser_url,full_text)
             VALUES(5101,'2026-12-05T12:00:00+00:00','monitor','Scoped','','needle with many unrelated extra words for a lower rank');",
        ).await.unwrap();
        let global: Vec<i64> = sqlx::query_scalar(
            "SELECT rowid FROM frames_fts WHERE frames_fts MATCH 'needle' ORDER BY rank LIMIT 5000",
        )
        .fetch_all(&db.pool)
        .await
        .unwrap();
        assert_eq!(global.len(), 5000);
        assert!(
            !global.contains(&5101),
            "fixture must exercise the old global cutoff"
        );
        if hybrid {
            db.seal_frame_payloads().await.unwrap();
        }
        for order in [Order::Ascending, Order::Descending] {
            for (query, fuzzy) in [("needle", false), ("need", true), ("\"needle\"", false)] {
                let groups = db
                    .search_grouped_matches(
                        query,
                        10,
                        0,
                        Some("2026-12-05T00:00:00Z".parse().unwrap()),
                        Some("2026-12-05T23:59:59Z".parse().unwrap()),
                        fuzzy,
                        order,
                        Some(vec!["Scoped".into()]),
                    )
                    .await
                    .unwrap();
                assert_eq!(ids(&groups), vec![5101]);
                assert_eq!(groups[0].frame_ids, vec![5101]);
                assert_eq!(groups[0].group_size, 1);
                assert_eq!(groups[0].start_time, groups[0].end_time);
                assert!(groups[0].representative.text.contains("unrelated"));
            }
        }
        db.close().await;
    }
}

#[tokio::test]
async fn ordering_ties_episode_boundaries_and_pages_are_deterministic() {
    for hybrid in [false, true] {
        let root = tempfile::tempdir().unwrap();
        let db = database(&root, hybrid, 2).await;
        db.execute_raw_sql_write(
            "INSERT INTO frames(id,timestamp,device_name,app_name,browser_url,full_text) VALUES
             (1,'2026-12-05T12:00:00+00:00','a','Scoped','','needle'),
             (2,'2026-12-05T12:00:00+00:00','b','Scoped','','needle'),
             (3,'2026-12-05T12:02:00+00:00','a','Scoped','','needle'),
             (4,'2026-12-05T12:04:01+00:00','a','Scoped','','needle'),
             (5,'2026-12-05T12:04:01+00:00','b','Scoped','','needle');",
        )
        .await
        .unwrap();
        for (order, expected) in [
            (Order::Ascending, vec![1, 2, 4, 5]),
            (Order::Descending, vec![5, 4, 3, 2]),
        ] {
            for query in ["needle", ""] {
                let all = db
                    .search_grouped_matches(query, 10, 0, None, None, false, order, None)
                    .await
                    .unwrap();
                assert_eq!(ids(&all), expected);
                for offset in 0..=4 {
                    let page = db
                        .search_grouped_matches(
                            query,
                            2,
                            offset,
                            None,
                            None,
                            false,
                            order,
                            Some(vec![]),
                        )
                        .await
                        .unwrap();
                    assert_eq!(
                        ids(&page),
                        expected
                            .iter()
                            .skip(offset as usize)
                            .take(2)
                            .copied()
                            .collect::<Vec<_>>()
                    );
                }
                assert!(db
                    .search_grouped_matches(query, 0, 0, None, None, false, order, None)
                    .await
                    .unwrap()
                    .is_empty());
            }
        }
        // App names remain bound values, never executable SQL.
        assert!(db
            .search_grouped_matches(
                "needle",
                10,
                0,
                None,
                None,
                false,
                Order::Ascending,
                Some(vec!["Scoped') OR 1=1 --".into()])
            )
            .await
            .unwrap()
            .is_empty());
        db.close().await;
    }
}

#[tokio::test]
async fn grouped_candidates_and_hydration_share_the_single_slot_snapshot() {
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(database(&root, true, 1).await);
    db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,device_name,browser_url,full_text) VALUES(1,'2026-12-05T12:00:00+00:00','a','','needle original')").await.unwrap();
    db.seal_frame_payloads().await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), db.read_snapshot(async {
        // The outer snapshot already owns the only read connection. Neither
        // candidate selection nor hydration may acquire a second pool slot.
        db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,device_name,browser_url,full_text) VALUES(2,'2026-12-05T12:05:00+00:00','a','','needle concurrent')").await.unwrap();
        let groups = db.search_grouped_matches("needle", 10, 0, None, None, false, Order::Descending, None).await.unwrap();
        assert_eq!(ids(&groups), vec![1]);
        assert_eq!(groups[0].representative.text, "needle original");
    })).await.expect("grouped search tried to borrow a second snapshot connection").unwrap();
    assert_eq!(
        ids(&db
            .search_grouped_matches("needle", 10, 0, None, None, false, Order::Descending, None)
            .await
            .unwrap()),
        vec![2, 1]
    );
    db.close().await;
}

#[tokio::test]
async fn grouped_snapshot_rejects_deletion_or_redaction_before_response_admission() {
    for deletion in [false, true] {
        let root = tempfile::tempdir().unwrap();
        let db = Arc::new(database(&root, true, 2).await);
        db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,device_name,browser_url,full_text) VALUES(1,'2026-12-05T12:00:00+00:00','a','','needle original')").await.unwrap();
        db.seal_frame_payloads().await.unwrap();
        // Read the replacement before occupying the only hybrid read lane.
        let mut replacement = db
            .frame_payloads(&[1], screenpipe_db::storage::Projection::All)
            .await
            .unwrap()
            .remove(&1)
            .unwrap();
        replacement.full_text = Some("redacted".into());
        let (ready, started) = tokio::sync::oneshot::channel();
        let (resume, resumed) = tokio::sync::oneshot::channel();
        let reader = Arc::clone(&db);
        let reading = tokio::spawn(async move {
            reader
                .read_snapshot(async {
                    // Pin the old candidate/payload revision, then revoke it before
                    // grouped selection and hydration. Old bytes may be assembled
                    // consistently, but must never pass final response admission.
                    ready.send(()).unwrap();
                    resumed.await.unwrap();
                    let groups = reader
                        .search_grouped_matches(
                            "needle",
                            10,
                            0,
                            None,
                            None,
                            false,
                            Order::Descending,
                            None,
                        )
                        .await
                        .unwrap();
                    assert_eq!(ids(&groups), vec![1]);
                    assert_eq!(groups[0].representative.text, "needle original");
                })
                .await
        });
        started.await.unwrap();
        if deletion {
            db.execute_raw_sql_write("DELETE FROM frames WHERE id=1")
                .await
                .unwrap();
        } else {
            assert!(db
                .replace_frame_payload(&replacement, "", 15, None, None)
                .await
                .unwrap());
        }
        resume.send(()).unwrap();
        let result = tokio::time::timeout(Duration::from_secs(5), reading)
            .await
            .expect("revoked grouped snapshot did not release")
            .unwrap();
        assert!(result.is_err(), "revoked grouped response was admitted");
        assert!(db
            .search_grouped_matches("needle", 10, 0, None, None, false, Order::Descending, None)
            .await
            .unwrap()
            .is_empty());
        db.close().await;
    }
}

#[tokio::test]
async fn cancelled_grouped_query_releases_worker_and_capture_can_continue() {
    // TEMP view lives only on this fixture's sole read connection. Its costly
    // timestamp forces real SQLite work before the first sorted candidate.
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(database(&root, false, 1).await);
    db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,device_name,browser_url,full_text) VALUES(1,'2026-12-05T12:00:00+00:00','a','','needle')").await.unwrap();
    let mut connection = db.pool.acquire().await.unwrap();
    // Read connections enable query_only (and mode=ro off macOS); lift it
    // only while installing this fixture's TEMP view.
    sqlx::query("PRAGMA query_only=OFF")
        .execute(&mut *connection)
        .await
        .unwrap();
    sqlx::query("CREATE TEMP VIEW frames AS SELECT id,
        (WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<100000000)
         SELECT printf('%s',sum(i)) FROM n) AS timestamp,
        device_name,browser_url,app_name,window_name,full_text,text_json,accessibility_tree_json,text_source,accessibility_text
        FROM main.frames").execute(&mut *connection).await.unwrap();
    sqlx::query("PRAGMA query_only=ON")
        .execute(&mut *connection)
        .await
        .unwrap();
    drop(connection);
    let reader = Arc::clone(&db);
    let task = tokio::spawn(async move {
        reader
            .search_grouped_matches("", 10, 0, None, None, false, Order::Ascending, None)
            .await
    });
    // Wait for the sole slot to be checked out, then allow the worker to start.
    tokio::time::timeout(Duration::from_secs(2), async {
        while db.pool.num_idle() != 0 {
            tokio::task::yield_now().await;
        }
    })
    .await
    .unwrap();
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert!(
        !task.is_finished(),
        "slow-query fixture did not stay active"
    );
    task.abort();
    // SearchMatchGroup has no Debug impl, so match instead of unwrap_err().
    assert!(matches!(task.await, Err(e) if e.is_cancelled()));
    tokio::time::timeout(Duration::from_secs(3), async {
        let mut connection = db.pool.acquire().await.unwrap();
        sqlx::query("PRAGMA query_only=OFF").execute(&mut *connection).await.unwrap();
        sqlx::query("DROP VIEW temp.frames").execute(&mut *connection).await.unwrap();
        sqlx::query("PRAGMA query_only=ON").execute(&mut *connection).await.unwrap();
        // A leaked cancellation handler interrupts this subsequent statement.
        let sum: i64 = sqlx::query_scalar("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<10000) SELECT sum(i) FROM n")
            .fetch_one(&mut *connection).await.unwrap();
        assert_eq!(sum, 50_005_000);
        drop(connection);
        db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,device_name,browser_url,full_text) VALUES(2,'2026-12-05T12:05:00+00:00','a','','needle durable')").await.unwrap();
        let groups = db.search_grouped_matches("needle", 10, 0, None, None, false, Order::Descending, None).await.unwrap();
        assert_eq!(ids(&groups), vec![2, 1]);
        db.close().await;
    }).await.expect("cancelled grouped search stranded the SQLite worker or reader");
    let reopened = database(&root, false, 1).await;
    assert_eq!(
        ids(&reopened
            .search_grouped_matches("needle", 10, 0, None, None, false, Order::Descending, None)
            .await
            .unwrap()),
        vec![2, 1]
    );
    reopened.close().await;
}
