-- DuoLedger Phase 4: Statement Imports & Reconciliation (Private by Default)

do $$ begin
  create type public.import_source_type as enum (
    'bank_csv', 'bank_pdf', 'excel', 'debit_card',
    'phonepe', 'bhim', 'samsung_pay', 'whatsapp_pay',
    'receipt_ocr', 'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.import_item_status as enum (
    'pending_review', 'confirmed', 'duplicate_skipped', 'ignored'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.statement_imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  source_type public.import_source_type not null default 'bank_csv',
  file_name text not null,
  is_ocr boolean not null default false,
  opening_balance_paise bigint,
  closing_balance_paise bigint,
  total_rows integer not null default 0,
  duplicate_rows integer not null default 0,
  confirmed_rows integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.import_review_items (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.statement_imports(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  occurred_at timestamptz not null,
  transaction_type public.transaction_type not null default 'expense',
  payment_channel public.payment_channel not null default 'upi',
  amount_paise bigint not null check (amount_paise > 0),
  merchant_or_source text not null default '',
  description text not null,
  reference_number text not null default '',
  is_ocr_unverified boolean not null default false,
  duplicate_of_tx_id uuid references public.transactions(id) on delete set null,
  duplicate_reason text not null default '',
  status public.import_item_status not null default 'pending_review',
  confirmed_tx_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_import_items_import on public.import_review_items(import_id);
create index if not exists idx_import_items_owner_status on public.import_review_items(owner_id, status);

alter table public.statement_imports enable row level security;
alter table public.import_review_items enable row level security;

-- Bank statements and import review queues are strictly private to their owner
create policy "statement_imports_own"
  on public.statement_imports for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy "import_review_items_own"
  on public.import_review_items for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.is_workspace_member(workspace_id));
