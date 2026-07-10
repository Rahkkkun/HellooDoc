-- Create credits table for patient wallet
CREATE TABLE public.patient_credits (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE,
    balance INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Create credit transactions table
CREATE TABLE public.credit_transactions (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL,
    amount INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('purchase', 'consultation', 'refund')),
    description TEXT,
    appointment_id UUID REFERENCES public.appointments(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Create doctor earnings table
CREATE TABLE public.doctor_earnings (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    doctor_id UUID NOT NULL,
    amount NUMERIC(10,2) NOT NULL,
    appointment_id UUID REFERENCES public.appointments(id),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'available', 'withdrawn')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Create payout requests table
CREATE TABLE public.payout_requests (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    doctor_id UUID NOT NULL,
    amount NUMERIC(10,2) NOT NULL,
    paypal_email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'rejected')),
    admin_notes TEXT,
    processed_by UUID,
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Add doctor verification fields to doctor_profiles
ALTER TABLE public.doctor_profiles 
ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'pending' CHECK (verification_status IN ('pending', 'approved', 'rejected')),
ADD COLUMN IF NOT EXISTS verification_notes TEXT,
ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS verified_by UUID,
ADD COLUMN IF NOT EXISTS paypal_email TEXT;

-- Add suspended status to patient_profiles
ALTER TABLE public.patient_profiles
ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

-- Enable RLS
ALTER TABLE public.patient_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_requests ENABLE ROW LEVEL SECURITY;

-- Patient credits policies
CREATE POLICY "Users can view own credits" ON public.patient_credits FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can manage all credits" ON public.patient_credits FOR ALL USING (public.has_role(auth.uid(), 'admin'));

-- Credit transactions policies
CREATE POLICY "Users can view own transactions" ON public.credit_transactions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can manage transactions" ON public.credit_transactions FOR ALL USING (public.has_role(auth.uid(), 'admin'));

-- Doctor earnings policies
CREATE POLICY "Doctors can view own earnings" ON public.doctor_earnings FOR SELECT USING (auth.uid() = doctor_id);
CREATE POLICY "Admins can manage earnings" ON public.doctor_earnings FOR ALL USING (public.has_role(auth.uid(), 'admin'));

-- Payout requests policies
CREATE POLICY "Doctors can view own payout requests" ON public.payout_requests FOR SELECT USING (auth.uid() = doctor_id);
CREATE POLICY "Doctors can create own payout requests" ON public.payout_requests FOR INSERT WITH CHECK (auth.uid() = doctor_id);
CREATE POLICY "Admins can manage payout requests" ON public.payout_requests FOR ALL USING (public.has_role(auth.uid(), 'admin'));

-- Admin policies for viewing all data
CREATE POLICY "Admins can view all patient profiles" ON public.patient_profiles FOR SELECT USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update patient profiles" ON public.patient_profiles FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update doctor verification" ON public.doctor_profiles FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));

-- Trigger for updated_at
CREATE TRIGGER update_patient_credits_updated_at BEFORE UPDATE ON public.patient_credits FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();