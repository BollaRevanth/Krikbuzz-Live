CREATE TABLE completed_matches (
  match_id text NOT NULL REFERENCES matches(id),
  cycle_id integer NOT NULL,
  completed_at timestamptz NOT NULL,
  scorecard jsonb NOT NULL,
  PRIMARY KEY (match_id, cycle_id)
);

ALTER TABLE matches ADD COLUMN latest_ball_seq bigint NOT NULL DEFAULT 0;
UPDATE matches m SET latest_ball_seq = COALESCE((SELECT MAX(seq) FROM balls WHERE match_id = m.id), 0);

CREATE INDEX completed_matches_recent ON completed_matches (completed_at DESC, match_id, cycle_id DESC);

INSERT INTO completed_matches (match_id, cycle_id, completed_at, scorecard)
SELECT DISTINCT ON (b.match_id, b.cycle_id) b.match_id, b.cycle_id, b.created_at, b.scorecard
FROM balls b JOIN matches m ON m.id = b.match_id
WHERE b.cycle_id < m.current_cycle AND b.scorecard->>'status' = 'complete'
ORDER BY b.match_id, b.cycle_id, b.seq DESC;

CREATE TABLE all_time_prediction_totals (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  points bigint NOT NULL,
  exact_hits bigint NOT NULL,
  adjacent_hits bigint NOT NULL,
  total_predictions bigint NOT NULL
);

CREATE TABLE demo_leaderboard_fans (
  id uuid PRIMARY KEY,
  name text NOT NULL
);

INSERT INTO demo_leaderboard_fans (id, name) VALUES
  ('4a605345-7f64-41ef-9060-ff3b69fabf6d', 'Mumbai Supporter (Demo)'),
  ('b8056c8c-c075-4606-9bc5-0e0a5c20abe5', 'Delhi Supporter (Demo)');
