-- DuoLedger: Multiple UPI IDs per user for seamless partner settlements (PhonePe, GPay, BHIM, Paytm, etc.)

alter table public.profiles
  add column if not exists upi_id text not null default '',
  add column if not exists upi_ids jsonb not null default '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
