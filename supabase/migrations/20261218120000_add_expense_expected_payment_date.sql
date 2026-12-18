alter table public.budget_items
  add column if not exists expected_payment_date date;

comment on column public.budget_items.expected_payment_date is
  'Expected date for the next or final payment for this wedding expense.';

create index if not exists budget_items_expected_payment_date_idx
  on public.budget_items(expected_payment_date)
  where expected_payment_date is not null;
