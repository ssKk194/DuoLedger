-- DuoLedger: Enforce no-future-timestamp rule on transactions at the database layer

create or replace function public.enforce_no_future_transaction()
returns trigger
language plpgsql
as $$
begin
  if new.occurred_at > (now() + interval '5 minutes') then
    raise exception 'Transaction date and time cannot be in the future';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_no_future_transaction on public.transactions;
create trigger trg_enforce_no_future_transaction
  before insert or update on public.transactions
  for each row execute function public.enforce_no_future_transaction();

NOTIFY pgrst, 'reload schema';
