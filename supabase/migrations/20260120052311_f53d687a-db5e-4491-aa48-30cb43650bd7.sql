-- Drop the existing foreign key constraint
ALTER TABLE public.credit_transactions
DROP CONSTRAINT IF EXISTS credit_transactions_appointment_id_fkey;

-- Recreate it with ON DELETE SET NULL
ALTER TABLE public.credit_transactions
ADD CONSTRAINT credit_transactions_appointment_id_fkey
FOREIGN KEY (appointment_id) REFERENCES public.appointments(id)
ON DELETE SET NULL;

-- Also fix doctor_earnings foreign key
ALTER TABLE public.doctor_earnings
DROP CONSTRAINT IF EXISTS doctor_earnings_appointment_id_fkey;

ALTER TABLE public.doctor_earnings
ADD CONSTRAINT doctor_earnings_appointment_id_fkey
FOREIGN KEY (appointment_id) REFERENCES public.appointments(id)
ON DELETE SET NULL;