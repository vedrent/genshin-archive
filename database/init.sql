CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('characters', 'weapons', 'materials', 'artifacts', 'books', 'story', 'world')),
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  sortName TEXT NOT NULL,
  summary TEXT NOT NULL,
  facts TEXT NOT NULL CHECK (json_valid(facts) AND json_type(facts) = 'object'),
  factText TEXT NOT NULL,
  gameplay TEXT NOT NULL,
  lore TEXT NOT NULL,
  content TEXT NOT NULL,
  sourceName TEXT NOT NULL,
  sourceUrl TEXT NOT NULL,
  sourceDate TEXT NOT NULL,
  sourceVersion TEXT NOT NULL,
  detailText TEXT NOT NULL DEFAULT '',
  updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (category, slug)
) STRICT;

CREATE INDEX IF NOT EXISTS records_catalog ON records (category, sortName, id);

CREATE VIRTUAL TABLE IF NOT EXISTS archive_fts USING fts5(
  title, summary, gameplay, lore, content, factText, detailText,
  content = 'records', content_rowid = 'id', tokenize = 'unicode61'
);

CREATE TRIGGER IF NOT EXISTS records_insert AFTER INSERT ON records BEGIN
  INSERT INTO archive_fts(rowid, title, summary, gameplay, lore, content, factText, detailText)
    VALUES (new.id, new.title, new.summary, new.gameplay, new.lore, new.content, new.factText, new.detailText);
END;

CREATE TRIGGER IF NOT EXISTS records_delete AFTER DELETE ON records BEGIN
  INSERT INTO archive_fts(archive_fts, rowid, title, summary, gameplay, lore, content, factText, detailText)
    VALUES ('delete', old.id, old.title, old.summary, old.gameplay, old.lore, old.content, old.factText, old.detailText);
END;

CREATE TRIGGER IF NOT EXISTS records_update AFTER UPDATE ON records BEGIN
  INSERT INTO archive_fts(archive_fts, rowid, title, summary, gameplay, lore, content, factText, detailText)
    VALUES ('delete', old.id, old.title, old.summary, old.gameplay, old.lore, old.content, old.factText, old.detailText);
  INSERT INTO archive_fts(rowid, title, summary, gameplay, lore, content, factText, detailText)
    VALUES (new.id, new.title, new.summary, new.gameplay, new.lore, new.content, new.factText, new.detailText);
END;
