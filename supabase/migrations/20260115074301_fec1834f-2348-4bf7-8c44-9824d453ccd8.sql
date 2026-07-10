-- Allow doctors to insert into their own doctor_credits
CREATE POLICY "Doctors can insert own credits"
ON public.doctor_credits
FOR INSERT
WITH CHECK (auth.uid() = doctor_id);

-- Allow doctors to update their own credits
CREATE POLICY "Doctors can update own credits"
ON public.doctor_credits
FOR UPDATE
USING (auth.uid() = doctor_id);

-- Allow doctors to insert their own earnings
CREATE POLICY "Doctors can insert own earnings"
ON public.doctor_earnings
FOR INSERT
WITH CHECK (auth.uid() = doctor_id);