CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('fan', 'admin')),
  password_hash text NOT NULL
);

CREATE TABLE matches (
  id text PRIMARY KEY,
  current_cycle integer NOT NULL DEFAULT 1,
  teams jsonb NOT NULL,
  scorecard jsonb NOT NULL,
  total_overs integer NOT NULL CHECK (total_overs > 0),
  simulator_running boolean NOT NULL,
  next_delivery_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE balls (
  seq BIGSERIAL PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  cycle_id integer NOT NULL,
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  over_number smallint NOT NULL CHECK (over_number > 0),
  runs smallint NOT NULL CHECK (runs >= 0),
  extra_runs smallint NOT NULL CHECK (extra_runs >= 0),
  extra_type text,
  legal boolean NOT NULL,
  is_wicket boolean NOT NULL,
  wicket_type text,
  batter text NOT NULL,
  bowler text NOT NULL,
  dismissed_batter text,
  commentary text NOT NULL,
  scorecard jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX balls_match_seq ON balls (match_id, seq);
CREATE INDEX balls_over ON balls (match_id, cycle_id, innings, over_number);

CREATE TABLE predictions (
  id uuid PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  cycle_id integer NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  over_number smallint NOT NULL CHECK (over_number > 0),
  bucket text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  actual_bucket text,
  points smallint CHECK (points IN (0, 3, 10)),
  UNIQUE (match_id, cycle_id, user_id, innings, over_number)
);

CREATE TABLE chat (
  id uuid PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  cycle_id integer NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX chat_recent ON chat (match_id, cycle_id, created_at DESC);

CREATE TABLE innings_summaries (
  match_id text NOT NULL REFERENCES matches(id),
  cycle_id integer NOT NULL,
  innings smallint NOT NULL,
  highlights jsonb NOT NULL,
  PRIMARY KEY (match_id, cycle_id, innings)
);

CREATE TABLE match_events (
  id BIGSERIAL PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX match_events_match_id ON match_events (match_id, id);
CREATE INDEX match_events_created_at ON match_events (created_at);
