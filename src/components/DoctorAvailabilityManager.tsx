import { useState, useEffect } from 'react';
import { Plus, Trash2, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

const daysOfWeek = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

const timeOptions = Array.from({ length: 28 }, (_, i) => {
  const hour = Math.floor(i / 2) + 7; // Start from 7 AM
  const minute = i % 2 === 0 ? '00' : '30';
  const time = `${hour.toString().padStart(2, '0')}:${minute}`;
  return time;
});

interface AvailabilitySlot {
  id: string;
  doctor_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_recurring: boolean;
}

export const DoctorAvailabilityManager = () => {
  const { user } = useAuth();
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // New slot form state
  const [selectedDay, setSelectedDay] = useState<string>('1');
  const [startTime, setStartTime] = useState<string>('09:00');
  const [endTime, setEndTime] = useState<string>('17:00');

  useEffect(() => {
    if (user) {
      fetchAvailability();
    }
  }, [user]);

  const fetchAvailability = async () => {
    if (!user) return;

    try {
      const { data, error } = await supabaseSession
        .from('doctor_availability')
        .select('*')
        .eq('doctor_id', user.id)
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true });

      if (error) throw error;
      setSlots(data || []);
    } catch (error) {
      console.error('Error fetching availability:', error);
      toast.error('Failed to load availability');
    } finally {
      setLoading(false);
    }
  };

  const handleAddSlot = async () => {
    if (!user) return;

    if (startTime >= endTime) {
      toast.error('End time must be after start time');
      return;
    }

    setSaving(true);

    try {
      const { error } = await supabaseSession
        .from('doctor_availability')
        .insert({
          doctor_id: user.id,
          day_of_week: parseInt(selectedDay),
          start_time: startTime,
          end_time: endTime,
          is_recurring: true,
        });

      if (error) throw error;

      toast.success('Availability slot added');
      fetchAvailability();
    } catch (error: any) {
      toast.error(error.message || 'Failed to add slot');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    try {
      const { error } = await supabaseSession
        .from('doctor_availability')
        .delete()
        .eq('id', slotId);

      if (error) throw error;

      setSlots(slots.filter(s => s.id !== slotId));
      toast.success('Slot removed');
    } catch (error: any) {
      toast.error(error.message || 'Failed to remove slot');
    }
  };

  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
      </div>
    );
  }

  // Group slots by day
  const slotsByDay = daysOfWeek.map(day => ({
    ...day,
    slots: slots.filter(s => s.day_of_week === day.value),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 mb-4">
        <Clock className="h-5 w-5 text-primary" />
        <h3 className="text-lg font-semibold">Manage Availability</h3>
      </div>

      {/* Add New Slot */}
      <div className="p-4 rounded-xl bg-muted/50 space-y-4">
        <Label className="text-sm font-medium">Add New Time Slot</Label>
        
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Select value={selectedDay} onValueChange={setSelectedDay}>
            <SelectTrigger>
              <SelectValue placeholder="Day" />
            </SelectTrigger>
            <SelectContent>
              {daysOfWeek.map((day) => (
                <SelectItem key={day.value} value={day.value.toString()}>
                  {day.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={startTime} onValueChange={setStartTime}>
            <SelectTrigger>
              <SelectValue placeholder="Start" />
            </SelectTrigger>
            <SelectContent>
              {timeOptions.map((time) => (
                <SelectItem key={time} value={time}>
                  {formatTime(time)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={endTime} onValueChange={setEndTime}>
            <SelectTrigger>
              <SelectValue placeholder="End" />
            </SelectTrigger>
            <SelectContent>
              {timeOptions.map((time) => (
                <SelectItem key={time} value={time}>
                  {formatTime(time)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button onClick={handleAddSlot} disabled={saving} variant="gradient">
            <Plus className="h-4 w-4 mr-1" />
            Add
          </Button>
        </div>
      </div>

      {/* Current Availability */}
      <div className="space-y-4">
        <Label className="text-sm font-medium">Your Weekly Schedule</Label>
        
        {slotsByDay.map((day) => (
          <div key={day.value} className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-lg bg-background border">
            <span className="font-medium w-24 text-sm">{day.label}</span>
            <div className="flex-1 flex flex-wrap gap-2">
              {day.slots.length > 0 ? (
                day.slots.map((slot) => (
                  <div
                    key={slot.id}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-sm"
                  >
                    <span>
                      {formatTime(slot.start_time)} - {formatTime(slot.end_time)}
                    </span>
                    <button
                      onClick={() => handleDeleteSlot(slot.id)}
                      className="hover:text-destructive transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">No availability set</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        These time slots will repeat weekly. Patients can only book during your available hours.
      </p>
    </div>
  );
};
