import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Calendar, Video, ArrowLeft, Trash2 } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

interface Appointment {
  id: string;
  patient_id: string;
  doctor_id: string;
  scheduled_at: string;
  health_issue: string;
  status: string;
  video_call_url: string | null;
  patient_profile?: {
    full_name: string;
    avatar_url: string | null;
    email: string | null;
  };
  doctor_profile?: {
    full_name: string;
    avatar_url: string | null;
    specialization?: string;
    email: string | null;
  };
}

const Appointments = () => {
  const navigate = useNavigate();
  const { user, userRole, loading: authLoading } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [appointmentToCancel, setAppointmentToCancel] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [appointmentToDelete, setAppointmentToDelete] = useState<string | null>(null);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [notYetDialogOpen, setNotYetDialogOpen] = useState(false);
  const [appointmentToJoin, setAppointmentToJoin] = useState<Appointment | null>(null);

  const JOIN_EARLY_WINDOW_MIN = 10;

  const handleJoinClick = (appointment: Appointment) => {
    const now = new Date();
    const scheduled = new Date(appointment.scheduled_at);
    const diffMin = (scheduled.getTime() - now.getTime()) / 60000;
    setAppointmentToJoin(appointment);
    if (diffMin > JOIN_EARLY_WINDOW_MIN) {
      setNotYetDialogOpen(true);
    } else {
      setJoinDialogOpen(true);
    }
  };

  const confirmJoinCall = () => {
    if (appointmentToJoin) {
      const id = appointmentToJoin.id;
      setJoinDialogOpen(false);
      setNotYetDialogOpen(false);
      setAppointmentToJoin(null);
      navigate(`/video-call/${id}`);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user && userRole) {
      fetchAppointments();
    }
  }, [user, userRole]);

  const fetchAppointments = async () => {
    if (!user) return;

    try {
      let query = supabaseSession
        .from('appointments')
        .select('*')
        .order('scheduled_at', { ascending: true });

      if (userRole === 'doctor') {
        query = query.eq('doctor_id', user.id);
      } else {
        query = query.eq('patient_id', user.id);
      }

      const { data, error } = await query;

      if (error) throw error;

      // Fetch related profiles
      const appointmentsWithProfiles = await Promise.all(
        (data || []).map(async (appointment) => {
          const otherUserId = userRole === 'doctor' ? appointment.patient_id : appointment.doctor_id;
          
          const { data: profileData } = await supabaseSession
            .from('profiles')
            .select('full_name, avatar_url, email')
            .eq('id', otherUserId)
            .maybeSingle();

          let doctorSpecialization = null;
          if (userRole === 'patient') {
            const { data: doctorData } = await supabaseSession
              .from('doctor_profiles')
              .select('specialization')
              .eq('user_id', appointment.doctor_id)
              .maybeSingle();
            doctorSpecialization = doctorData?.specialization;
          }

          return {
            ...appointment,
            [userRole === 'doctor' ? 'patient_profile' : 'doctor_profile']: {
              full_name: profileData?.full_name || 'Unknown',
              avatar_url: profileData?.avatar_url,
              email: profileData?.email,
              ...(userRole === 'patient' && { specialization: doctorSpecialization }),
            },
          };
        })
      );

      setAppointments(appointmentsWithProfiles);
    } catch (error) {
      console.error('Error fetching appointments:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAppointment = async (appointmentId: string) => {
    try {
      const videoCallUrl = `https://meet.hellodoc.com/${appointmentId}`;
      
      const { error } = await supabaseSession
        .from('appointments')
        .update({ status: 'confirmed', video_call_url: videoCallUrl })
        .eq('id', appointmentId);

      if (error) throw error;

      // Send confirmation emails to both patient and doctor
      try {
        await supabaseSession.functions.invoke('send-appointment-email', {
          body: { type: 'confirmation', appointmentId }
        });
        console.log('Confirmation emails sent successfully');
      } catch (emailError) {
        console.error('Failed to send confirmation emails:', emailError);
        // Don't fail the confirmation if email fails
      }

      toast.success('Appointment confirmed! Earnings will be credited after the video consultation.');
      fetchAppointments();
    } catch (error: any) {
      toast.error(error.message || 'Failed to confirm appointment');
    }
  };

  const creditDoctorForAppointment = async (appointmentId: string) => {
    if (!user) return;
    
    try {
      // Fetch doctor's consultation fee
      const { data: doctorProfile } = await supabaseSession
        .from('doctor_profiles')
        .select('consultation_fee')
        .eq('user_id', user.id)
        .maybeSingle();

      const consultationFee = doctorProfile?.consultation_fee || 50; // Default ₹50 if not set

      // Check if doctor_credits record exists
      const { data: existingCredits } = await supabaseSession
        .from('doctor_credits')
        .select('balance')
        .eq('doctor_id', user.id)
        .maybeSingle();

      if (existingCredits) {
        // Update existing balance
        await supabaseSession
          .from('doctor_credits')
          .update({ balance: existingCredits.balance + consultationFee })
          .eq('doctor_id', user.id);
      } else {
        // Create new record
        await supabaseSession
          .from('doctor_credits')
          .insert({ doctor_id: user.id, balance: consultationFee });
      }

      // Record the earning
      await supabaseSession
        .from('doctor_earnings')
        .insert({
          doctor_id: user.id,
          appointment_id: appointmentId,
          amount: consultationFee,
          status: 'pending'
        });

      return consultationFee;
    } catch (error) {
      console.error('Error crediting doctor:', error);
      return 0;
    }
  };

  const handleCancelAppointment = async () => {
    if (!appointmentToCancel) return;

    try {
      const { error } = await supabaseSession
        .from('appointments')
        .update({ status: 'cancelled' })
        .eq('id', appointmentToCancel);

      if (error) throw error;

      toast.success('Appointment cancelled');
      setCancelDialogOpen(false);
      setAppointmentToCancel(null);
      fetchAppointments();
    } catch (error: any) {
      toast.error(error.message || 'Failed to cancel appointment');
    }
  };

  const handleDeleteAppointment = async () => {
    if (!appointmentToDelete) return;

    try {
      const { error } = await supabaseSession
        .from('appointments')
        .delete()
        .eq('id', appointmentToDelete);

      if (error) throw error;

      toast.success('Appointment deleted');
      setDeleteDialogOpen(false);
      setAppointmentToDelete(null);
      fetchAppointments();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete appointment');
    }
  };

  const isPastAppointment = (scheduledAt: string) => {
    return new Date(scheduledAt) < new Date();
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'pending':
        return 'bg-yellow-500';
      case 'confirmed':
        return 'bg-green-500';
      case 'cancelled':
        return 'bg-red-500';
      case 'completed':
        return 'bg-blue-500';
      default:
        return 'bg-gray-500';
    }
  };

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-accent/5">
      <Header />
      
      <main className="container mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold">
              {userRole === 'doctor' ? (
                <>My <span className="gradient-text">Patients</span></>
              ) : (
                <>My <span className="gradient-text">Appointments</span></>
              )}
            </h1>
            <p className="text-muted-foreground mt-1">
              {userRole === 'doctor'
                ? 'Manage your patient appointments'
                : 'View and manage your scheduled consultations'}
            </p>
          </div>
        </div>

        {/* Appointments List */}
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
            <p className="mt-4 text-muted-foreground">Loading appointments...</p>
          </div>
        ) : appointments.length > 0 ? (
          <div className="space-y-4">
            {appointments.map((appointment, index) => {
              const profile = userRole === 'doctor' ? appointment.patient_profile : appointment.doctor_profile;
              const scheduledDate = new Date(appointment.scheduled_at);
              
              return (
                <div
                  key={appointment.id}
                  className="glass rounded-xl p-6 animate-fade-in-up"
                  style={{ animationDelay: `${index * 0.1}s` }}
                >
                  <div className="flex flex-col md:flex-row md:items-center gap-4">
                    <Avatar className="h-16 w-16">
                      <AvatarImage src={profile?.avatar_url || undefined} />
                      <AvatarFallback className="bg-gradient-to-r from-primary to-accent text-primary-foreground text-lg">
                        {getInitials(profile?.full_name || 'U')}
                      </AvatarFallback>
                    </Avatar>
                    
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="text-lg font-semibold">{profile?.full_name}</h3>
                        <span className={`px-2 py-0.5 text-xs font-medium rounded-full text-white ${getStatusBadgeClass(appointment.status)}`}>
                          {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
                        </span>
                      </div>
                      {profile?.email && (
                        <p className="text-sm text-muted-foreground">{profile.email}</p>
                      )}
                    {userRole === 'patient' && (profile as any)?.specialization && (
                        <p className="text-primary text-sm">{(profile as any).specialization}</p>
                      )}
                      <p className="text-muted-foreground text-sm mt-1">
                        {format(scheduledDate, "MMMM d, yyyy 'at' h:mm a")}
                      </p>
                    </div>
                    
                    <div className="flex flex-wrap gap-2">
                      {appointment.status === 'confirmed' && (
                        <Button
                          variant="gradient"
                          size="sm"
                          onClick={() => handleJoinClick(appointment)}
                          disabled={isPastAppointment(appointment.scheduled_at)}
                          className={isPastAppointment(appointment.scheduled_at) ? 'opacity-50 cursor-not-allowed' : ''}
                        >
                          <Video className="mr-2 h-4 w-4" />
                          {isPastAppointment(appointment.scheduled_at) ? 'Call Ended' : 'Join Call'}
                        </Button>
                      )}
                      {userRole === 'doctor' && appointment.status === 'pending' && (
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => handleConfirmAppointment(appointment.id)}
                        >
                          Confirm
                        </Button>
                      )}
                      {appointment.status === 'pending' && (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => {
                            setAppointmentToCancel(appointment.id);
                            setCancelDialogOpen(true);
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                      {isPastAppointment(appointment.scheduled_at) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setAppointmentToDelete(appointment.id);
                            setDeleteDialogOpen(true);
                          }}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                  
                  {/* Health Issue */}
                  <div className="mt-4 p-4 rounded-lg bg-muted/50">
                    <p className="text-sm">
                      <span className="font-medium">Health Issue:</span>{' '}
                      {appointment.health_issue}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-16">
            <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Calendar className="h-10 w-10 text-muted-foreground" />
            </div>
            <h3 className="text-xl font-semibold mb-2">No appointments yet</h3>
            <p className="text-muted-foreground mb-4">
              {userRole === 'doctor'
                ? "You don't have any patient appointments yet"
                : "Book your first consultation with a doctor"}
            </p>
            {userRole === 'patient' && (
              <Button variant="gradient" onClick={() => navigate('/doctors')}>
                Find Doctors
              </Button>
            )}
          </div>
        )}
      </main>

      {/* Cancel Dialog */}
      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel Appointment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to cancel this appointment? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Appointment</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancelAppointment} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Cancel Appointment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Appointment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this appointment record? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Record</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAppointment} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Join Confirmation Dialog */}
      <AlertDialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Join Video Call</AlertDialogTitle>
            <AlertDialogDescription>
              {appointmentToJoin && (
                <>Your appointment is scheduled for {format(new Date(appointmentToJoin.scheduled_at), "MMMM d, yyyy 'at' h:mm a")}. Do you want to join the call now?</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not Now</AlertDialogCancel>
            <AlertDialogAction onClick={confirmJoinCall}>Yes, Join Call</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Too Early Dialog */}
      <AlertDialog open={notYetDialogOpen} onOpenChange={setNotYetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>It's Not Time Yet</AlertDialogTitle>
            <AlertDialogDescription>
              {appointmentToJoin && (
                <>This appointment is scheduled for {format(new Date(appointmentToJoin.scheduled_at), "MMMM d, yyyy 'at' h:mm a")}. You can join up to {JOIN_EARLY_WINDOW_MIN} minutes before the scheduled time. Do you still want to join the call now?</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Wait</AlertDialogCancel>
            <AlertDialogAction onClick={confirmJoinCall}>Join Anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Appointments;
