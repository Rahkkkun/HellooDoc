-- Allow users to insert their own initial patient_credits record
CREATE POLICY "Users can insert own credits" 
ON public.patient_credits 
FOR INSERT 
WITH CHECK (auth.uid() = user_id);

-- Allow users to insert their own credit transactions
CREATE POLICY "Users can insert own transactions" 
ON public.credit_transactions 
FOR INSERT 
WITH CHECK (auth.uid() = user_id);