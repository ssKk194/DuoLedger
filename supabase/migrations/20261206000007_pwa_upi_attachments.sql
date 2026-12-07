-- DuoLedger Enhancement: Partner UPI ID for 1-tap settlements & Transaction Receipt Attachments

alter table public.profiles
  add column if not exists upi_id text not null default '';

alter table public.transactions
  add column if not exists attachment_path text;

-- Allow workspace members to view signed-URL-eligible shared transaction attachments
-- when stored under the uploader's user_id folder (enforced in app + private bucket).
