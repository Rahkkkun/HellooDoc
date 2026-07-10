-- Create table for doctor availability slots
CREATE TABLE public.doctor_availability (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  doctor_id UUID NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_recurring BOOLEAN NOT NULL DEFAULT true,
  specific_date DATE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT valid_time_range CHECK (end_time > start_time)
);

-- Enable RLS
ALTER TABLE public.doctor_availability ENABLE ROW LEVEL SECURITY;

-- Doctors can manage their own availability
CREATE POLICY "Doctors can view own availability"
ON public.doctor_availability
FOR SELECT
USING (auth.uid() = doctor_id);

CREATE POLICY "Doctors can insert own availability"
ON public.doctor_availability
FOR INSERT
WITH CHECK (auth.uid() = doctor_id);

CREATE POLICY "Doctors can update own availability"
ON public.doctor_availability
FOR UPDATE
USING (auth.uid() = doctor_id);

CREATE POLICY "Doctors can delete own availability"
ON public.doctor_availability
FOR DELETE
USING (auth.uid() = doctor_id);

-- Patients can view all doctor availability for booking
CREATE POLICY "Patients can view all availability"
ON public.doctor_availability
FOR SELECT
USING (true);

-- Create trigger for updated_at
CREATE TRIGGER update_doctor_availability_updated_at
BEFORE UPDATE ON public.doctor_availability
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create index for faster queries
CREATE INDEX idx_doctor_availability_doctor_id ON public.doctor_availability(doctor_id);
CREATE INDEX idx_doctor_availability_day ON public.doctor_availability(day_of_week);