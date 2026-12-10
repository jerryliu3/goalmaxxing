-- Only invoke the Vercel push outbox route every 5 minutes when at least one
-- pending notification is actually ready to send.

do $http$
begin
  begin
    perform cron.unschedule('flush-notification-outbox-five-min');
  exception
    when others then null;
  end;

  perform cron.schedule(
    'flush-notification-outbox-five-min',
    '*/5 * * * *',
    $job$
      with push_cron_secrets as (
        select
          (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'push_outbox_url'
          ) as outbox_url,
          (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'push_cron_secret'
          ) as cron_secret
      )
      select net.http_post(
        url := outbox_url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || cron_secret
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 10000
      )
      from push_cron_secrets
      where outbox_url is not null
        and cron_secret is not null
        and exists (
          select 1
          from public.notification_outbox outbox
          where outbox.state = 'pending'::public.notification_state
            and outbox.available_at <= pg_catalog.now()
        );
    $job$
  );
exception
  when others then null;
end;
$http$;
