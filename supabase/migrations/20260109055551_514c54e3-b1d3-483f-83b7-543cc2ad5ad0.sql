-- Create doctor_credits table to track doctor credit balance
CREATE TABLE public.doctor_credits (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  doctor_id UUID NOT NULL UNIQUE,
  balance INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.doctor_credits ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Doctors can view own credits"
ON public.doctor_credits
FOR SELECT
USING (auth.uid() = doctor_id);

CREATE POLICY "Admins can manage all doctor credits"
ON public.doctor_credits
FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_doctor_credits_updated_at
BEFORE UPDATE ON public.doctor_credits
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();