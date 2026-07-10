-- Allow users to delete their own appointments (past appointments only)
CREATE POLICY "Users can delete own appointments"
ON public.appointments
FOR DELETE
USING (
  (auth.uid() = patient_id OR auth.uid() = doctor_id)
  AND scheduled_at < now()
);