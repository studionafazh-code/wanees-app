CREATE UNIQUE INDEX tasks_unique_active_title_time
ON tasks(user_id, lower(title), starts_at)
WHERE completed_at IS NULL;
