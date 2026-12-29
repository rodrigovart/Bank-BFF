CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  paired_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);

-- No máximo uma linha: só um pareamento fica aberto por vez.
CREATE TABLE pairing (
  only_one boolean PRIMARY KEY DEFAULT true CHECK (only_one),
  code_hash bytea NOT NULL,
  expires_at timestamptz NOT NULL
);
