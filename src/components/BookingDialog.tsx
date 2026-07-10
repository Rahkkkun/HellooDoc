import { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Calendar as CalendarIcon, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

interface Doctor {
  user_id: string;
  specialization: string;
  consultation_fee: number | null;
  profiles: {
    full_name: string;
    avatar_url: string | null;
  } | null;
}

interface BookingDialogProps {
  doctor: Doctor | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface AvailabilitySlot {
  day_of_week: number;
  start_time: string;
  end_time: string;
}

// Default time slots for all doctors (full day availability)
const defaultTimeSlots = [
  '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', 
  '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
  '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
  '16:00', '16:30', '17:00', '17:30', '18:00', '18:30',
  '19:00', '19:30', '20:00', '20:30', '21:00',
];

export const BookingDialog = ({ doctor, open, onOpenChange }: BookingDialogProps) => {
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [healthIssue, setHealthIssue] = useState('');
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [doctorAvailability, setDoctorAvailability] = useState<AvailabilitySlot[]>([]);
  const [availableTimeSlots, setAvailableTimeSlots] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch doctor's availability when dialog opens
  useEffect(() => {
    if (doctor && open) {
      fetchDoctorAvailability();
    }
  }, [doctor, open]);

  const fetchDoctorAvailability = async () => {
    if (!doctor) return;

    const { data, error } = await supabaseSession
      .from('doctor_availability')
      .select('day_of_week, start_time, end_time')
      .eq('doctor_id', doctor.user_id);

    if (error) {
      console.error('Error fetching doctor availability:', error);
      return;
    }

    setDoctorAvailability(data || []);
  };

  // Generate time slots based on doctor's availability for selected date
  useEffect(() => {
    if (!selectedDate || !doctor) {
      setAvailableTimeSlots([]);
      return;
    }

    const dayOfWeek = selectedDate.getDay();
    const daySlots = doctorAvailability.filter(slot => slot.day_of_week === dayOfWeek);

    if (daySlots.length === 0) {
      // Use default slots if no custom availability
      setAvailableTimeSlots(defaultTimeSlots);
      return;
    }

    // Generate 30-minute slots from doctor's availability
    const slots: string[] = [];
    daySlots.forEach(slot => {
      const [startHour, startMin] = slot.start_time.split(':').map(Number);
      const [endHour, endMin] = slot.end_time.split(':').map(Number);
      
      let currentHour = startHour;
      let currentMin = startMin;

      while (currentHour < endHour || (currentHour === endHour && currentMin < endMin)) {
        const timeStr = `${currentHour.toString().padStart(2, '0')}:${currentMin.toString().padStart(2, '0')}`;
        slots.push(timeStr);

        currentMin += 30;
        if (currentMin >= 60) {
          currentMin = 0;
          currentHour += 1;
        }
      }
    });

    // Sort and remove duplicates
    const uniqueSlots = [...new Set(slots)].sort();
    setAvailableTimeSlots(uniqueSlots);
  }, [selectedDate, doctorAvailability, doctor]);

  useEffect(() => {
    if (doctor && selectedDate) {
      fetchBookedSlots();
    }
  }, [doctor, selectedDate]);

  const fetchBookedSlots = async () => {
    if (!doctor || !selectedDate) return;
    
    const startOfDay = new Date(selectedDate);
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date(selectedDate);
    endOfDay.setHours(23, 59, 59, 999);
    
    const { data, error } = await supabaseSession
      .from('appointments')
      .select('scheduled_at')
      .eq('doctor_id', doctor.user_id)
      .in('status', ['pending', 'confirmed'])
      .gte('scheduled_at', startOfDay.toISOString())
      .lte('scheduled_at', endOfDay.toISOString());
    
    if (error) {
      console.error('Error fetching booked slots:', error);
      return;
    }
    
    const slots = data.map(appointment => {
      const date = new Date(appointment.scheduled_at);
      return format(date, 'HH:mm');
    });
    
    setBookedSlots(slots);
  };

const handleSubmit = async () => {
    if (!user || !doctor || !selectedDate || !selectedTime || !healthIssue.trim()) {
      toast.error('Please fill in all fields');
      return;
    }
    
    setIsSubmitting(true);
    
    try {
      const APPOINTMENT_COST = 2; // 2 credits per appointment

      // Check patient credit balance
      const { data: patientCredits, error: creditError } = await supabaseSession
        .from('patient_credits')
        .select('id, balance')
        .eq('user_id', user.id)
        .maybeSingle();

      if (creditError) throw creditError;

      const currentBalance = patientCredits?.balance || 0;
      if (currentBalance < APPOINTMENT_COST) {
        toast.error(`Insufficient credits. You need ${APPOINTMENT_COST} credits to book an appointment.`);
        setIsSubmitting(false);
        return;
      }

      const [hours, minutes] = selectedTime.split(':');
      const scheduledAt = new Date(selectedDate);
      scheduledAt.setHours(parseInt(hours), parseInt(minutes), 0, 0);
      
      // Create appointment
      const { data: appointment, error: appointmentError } = await supabaseSession
        .from('appointments')
        .insert({
          patient_id: user.id,
          doctor_id: doctor.user_id,
          scheduled_at: scheduledAt.toISOString(),
          health_issue: healthIssue.trim(),
          status: 'pending',
        })
        .select('id')
        .single();
      
      if (appointmentError) throw appointmentError;

      // Deduct credits from patient
      await supabaseSession
        .from('patient_credits')
        .update({ balance: currentBalance - APPOINTMENT_COST })
        .eq('id', patientCredits!.id);

      // Record patient transaction
      await supabaseSession
        .from('credit_transactions')
        .insert({
          user_id: user.id,
          amount: APPOINTMENT_COST,
          type: 'consultation',
          description: `Consultation with Dr. ${doctor.profiles?.full_name || 'Doctor'}`,
          appointment_id: appointment.id,
        });

      // Doctor will be credited when they confirm the appointment
      
      toast.success('Appointment booked successfully! Waiting for doctor confirmation.');
      onOpenChange(false);
      resetForm();
    } catch (error: any) {
      toast.error(error.message || 'Failed to book appointment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setSelectedDate(undefined);
    setSelectedTime(null);
    setHealthIssue('');
    setBookedSlots([]);
    setAvailableTimeSlots([]);
  };

  const isSlotBooked = (time: string) => bookedSlots.includes(time);

  // Check if a date has availability
  const isDateAvailable = (date: Date) => {
    if (doctorAvailability.length === 0) return true; // Default to available if no custom slots
    const dayOfWeek = date.getDay();
    return doctorAvailability.some(slot => slot.day_of_week === dayOfWeek);
  };

  if (!doctor) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl gradient-text">Book Appointment</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-6 py-4">
          {/* Doctor Info */}
          <div className="flex items-center gap-4 p-4 rounded-xl bg-muted/50">
            <div className="flex-1">
              <h3 className="font-semibold text-lg">{doctor.profiles?.full_name || 'Doctor'}</h3>
              <p className="text-primary">{doctor.specialization}</p>
              {doctor.consultation_fee && (
                <p className="text-sm text-muted-foreground mt-1">
                  Consultation Fee: ₹{doctor.consultation_fee}
                </p>
              )}
            </div>
          </div>
          
          {/* Date Selection */}
          <div>
            <Label className="text-base mb-3 block">
              <CalendarIcon className="inline-block mr-2 h-4 w-4" />
              Select Date
            </Label>
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={(date) => {
                setSelectedDate(date);
                setSelectedTime(null); // Reset time when date changes
              }}
              disabled={(date) => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                return date < today || date.getDay() === 0 || !isDateAvailable(date);
              }}
              className="rounded-xl border p-3 pointer-events-auto"
            />
            {doctorAvailability.length > 0 && (
              <p className="text-xs text-muted-foreground mt-2">
                Only dates with doctor availability are selectable
              </p>
            )}
          </div>
          
          {/* Time Selection */}
          <div>
            <Label className="text-base mb-3 block">
              <Clock className="inline-block mr-2 h-4 w-4" />
              Select Time
            </Label>
            {selectedDate ? (
              availableTimeSlots.length > 0 ? (
                <div className="grid grid-cols-4 gap-2">
                  {availableTimeSlots.map((time) => {
                    const booked = isSlotBooked(time);
                    const selected = selectedTime === time;
                    return (
                      <Button
                        key={time}
                        type="button"
                        variant={selected ? 'gradient' : booked ? 'destructive' : 'outline'}
                        size="sm"
                        disabled={booked}
                        onClick={() => setSelectedTime(time)}
                        className={booked ? 'opacity-50 cursor-not-allowed' : ''}
                      >
                        {time}
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">No available time slots for this date</p>
              )
            ) : (
              <p className="text-muted-foreground text-sm">Please select a date first</p>
            )}
          </div>
          
          {/* Health Issue */}
          <div>
            <Label htmlFor="healthIssue" className="text-base mb-3 block">
              Describe Your Health Issue
            </Label>
            <Textarea
              id="healthIssue"
              value={healthIssue}
              onChange={(e) => setHealthIssue(e.target.value)}
              placeholder="Please describe your symptoms or health concerns..."
              className="min-h-[100px]"
              required
            />
          </div>
          
          {/* Actions */}
          <div className="flex gap-4 pt-4">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              variant="gradient"
              className="flex-1"
              onClick={handleSubmit}
              disabled={isSubmitting || !selectedDate || !selectedTime || !healthIssue.trim()}
            >
              {isSubmitting ? 'Booking...' : 'Confirm Booking'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
