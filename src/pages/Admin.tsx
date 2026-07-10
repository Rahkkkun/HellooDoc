import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { 
  Shield, Users, Stethoscope, DollarSign, AlertTriangle,
  CheckCircle, XCircle, Clock, TrendingUp, UserX, Coins
} from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import {
  CREDIT_VALUE,
  PLATFORM_FEE_PER_CREDIT,
  DOCTOR_EARNINGS_PER_CREDIT,
  calculateTotalAmount,
  calculatePlatformFee,
  calculateNetPayout,
} from '@/lib/creditConstants';
interface DoctorForVerification {
  id: string;
  user_id: string;
  specialization: string;
  license_number: string;
  years_of_experience: number;
  hospital_affiliation: string | null;
  verification_status: string;
  profiles: {
    full_name: string;
    email: string;
    avatar_url: string | null;
  } | null;
}

interface PayoutRequest {
  id: string;
  doctor_id: string;
  amount: number;
  paypal_email: string;
  status: string;
  created_at: string;
  profiles: {
    full_name: string;
    email: string;
  } | null;
}

interface Patient {
  id: string;
  user_id: string;
  is_suspended: boolean;
  suspension_reason: string | null;
  profiles: {
    full_name: string;
    email: string;
    avatar_url: string | null;
  } | null;
}

interface Stats {
  totalPatients: number;
  totalDoctors: number;
  pendingVerifications: number;
  pendingPayouts: number;
  totalAppointments: number;
  totalRevenue: number;
}

const Admin = () => {
  const navigate = useNavigate();
  const { user, userRole, loading: authLoading } = useAuth();
  const [doctors, setDoctors] = useState<DoctorForVerification[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [stats, setStats] = useState<Stats>({
    totalPatients: 0,
    totalDoctors: 0,
    pendingVerifications: 0,
    pendingPayouts: 0,
    totalAppointments: 0,
    totalRevenue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorForVerification | null>(null);
  const [verificationNotes, setVerificationNotes] = useState('');
  const [selectedPayout, setSelectedPayout] = useState<PayoutRequest | null>(null);
  const [payoutNotes, setPayoutNotes] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [suspensionReason, setSuspensionReason] = useState('');
  const [doctorToRemove, setDoctorToRemove] = useState<DoctorForVerification | null>(null);
  const [removeReason, setRemoveReason] = useState('');

  useEffect(() => {
    if (!authLoading && (!user || userRole !== 'admin')) {
      navigate('/admin/login');
    }
  }, [user, userRole, authLoading, navigate]);

  useEffect(() => {
    if (user && userRole === 'admin') {
      fetchData();
    }
  }, [user, userRole]);

  const fetchData = async () => {
    try {
      // Fetch doctors pending verification
      const { data: doctorData } = await supabaseSession
        .from('doctor_profiles')
        .select('*');

      if (doctorData) {
        const doctorUserIds = doctorData.map(d => d.user_id);
        const { data: profiles } = await supabaseSession
          .from('profiles')
          .select('id, full_name, email, avatar_url')
          .in('id', doctorUserIds);

        const doctorsWithProfiles = doctorData.map(d => ({
          ...d,
          profiles: profiles?.find(p => p.id === d.user_id) || null
        }));
        setDoctors(doctorsWithProfiles);
      }

      // Fetch payout requests
      const { data: payoutData } = await supabaseSession
        .from('payout_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (payoutData) {
        const doctorIds = payoutData.map(p => p.doctor_id);
        const { data: profiles } = await supabaseSession
          .from('profiles')
          .select('id, full_name, email')
          .in('id', doctorIds);

        const payoutsWithProfiles = payoutData.map(p => ({
          ...p,
          profiles: profiles?.find(pr => pr.id === p.doctor_id) || null
        }));
        setPayouts(payoutsWithProfiles);
      }

      // Fetch patients
      const { data: patientData } = await supabaseSession
        .from('patient_profiles')
        .select('*');

      if (patientData) {
        const patientUserIds = patientData.map(p => p.user_id);
        const { data: profiles } = await supabaseSession
          .from('profiles')
          .select('id, full_name, email, avatar_url')
          .in('id', patientUserIds);

        const patientsWithProfiles = patientData.map(p => ({
          ...p,
          profiles: profiles?.find(pr => pr.id === p.user_id) || null
        }));
        setPatients(patientsWithProfiles);
      }

      // Calculate stats
      const { count: appointmentCount } = await supabaseSession
        .from('appointments')
        .select('*', { count: 'exact', head: true });

      // Calculate total platform revenue from completed payouts
      const completedPayouts = payoutData?.filter(p => p.status === 'completed') || [];
      const totalCreditsProcessed = completedPayouts.reduce((sum, p) => sum + Number(p.amount), 0);
      const platformRevenue = calculatePlatformFee(totalCreditsProcessed);

      setStats({
        totalPatients: patientData?.length || 0,
        totalDoctors: doctorData?.length || 0,
        pendingVerifications: doctorData?.filter(d => d.verification_status === 'pending').length || 0,
        pendingPayouts: payoutData?.filter(p => p.status === 'pending').length || 0,
        totalAppointments: appointmentCount || 0,
        totalRevenue: platformRevenue,
      });
    } catch (error) {
      console.error('Error fetching admin data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyDoctor = async (status: 'approved' | 'rejected') => {
    if (!selectedDoctor) return;

    try {
      if (status === 'rejected') {
        // Delete the user account entirely
        const { data: { session } } = await supabaseSession.auth.getSession();
        const response = await supabaseSession.functions.invoke('delete-user', {
          body: { userId: selectedDoctor.user_id },
        });

        if (response.error) throw response.error;
        
        toast.success('Doctor rejected and account deleted successfully');
      } else {
        const { error } = await supabaseSession
          .from('doctor_profiles')
          .update({
            verification_status: status,
            verification_notes: verificationNotes,
            verified_at: new Date().toISOString(),
            verified_by: user?.id,
          })
          .eq('id', selectedDoctor.id);

        if (error) throw error;
        toast.success('Doctor approved successfully');
      }

      setSelectedDoctor(null);
      setVerificationNotes('');
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to update verification status');
    }
  };

  const handleProcessPayout = async (status: 'completed' | 'rejected') => {
    if (!selectedPayout) return;

    const credits = Number(selectedPayout.amount);

    try {
      // Verify doctor has sufficient credits before processing
      if (status === 'completed') {
        let { data: doctorCredits } = await supabaseSession
          .from('doctor_credits')
          .select('id, balance')
          .eq('doctor_id', selectedPayout.doctor_id)
          .maybeSingle();

        // Backward-compatible fix: older versions deducted the doctor's balance
        // immediately when the payout request was created. In that case the balance
        // can be 0 while the request amount is > 0.
        if (doctorCredits && doctorCredits.balance < credits && doctorCredits.balance === 0) {
          await supabaseSession
            .from('doctor_credits')
            .update({ balance: credits })
            .eq('id', doctorCredits.id);

          doctorCredits = { ...doctorCredits, balance: credits };
        }

        if (!doctorCredits || doctorCredits.balance < credits) {
          toast.error('Doctor has insufficient credits for this payout');
          return;
        }

        // Deduct credits from doctor's balance
        await supabaseSession
          .from('doctor_credits')
          .update({ balance: doctorCredits.balance - credits })
          .eq('id', doctorCredits.id);

        // Record the transaction
        await supabaseSession
          .from('credit_transactions')
          .insert({
            user_id: selectedPayout.doctor_id,
            amount: credits,
            type: 'payout',
            description: `Payout of ${credits} credits (₹${calculateNetPayout(credits)} net)`,
          });

        // Update earnings status
        await supabaseSession
          .from('doctor_earnings')
          .update({ status: 'withdrawn' })
          .eq('doctor_id', selectedPayout.doctor_id)
          .eq('status', 'available');
      }

      // Update payout request status
      const { error } = await supabaseSession
        .from('payout_requests')
        .update({
          status,
          admin_notes: payoutNotes,
          processed_by: user?.id,
          processed_at: new Date().toISOString(),
        })
        .eq('id', selectedPayout.id);

      if (error) throw error;

      const netPayout = calculateNetPayout(credits);
      toast.success(`Payout ${status === 'completed' ? `processed (₹${netPayout} sent)` : 'rejected'} successfully`);
      setSelectedPayout(null);
      setPayoutNotes('');
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to process payout');
    }
  };

  const handleSuspendPatient = async (deleteAccount: boolean) => {
    if (!selectedPatient) return;

    try {
      if (deleteAccount) {
        // Delete the user account entirely
        const response = await supabaseSession.functions.invoke('delete-user', {
          body: { userId: selectedPatient.user_id },
        });

        if (response.error) throw response.error;
        
        toast.success('Patient removed and account deleted successfully');
      } else {
        // Just unsuspend (restore) - but we're now deleting instead
        toast.info('Account management updated');
      }

      setSelectedPatient(null);
      setSuspensionReason('');
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to remove patient');
    }
  };

  const handleRemoveDoctor = async () => {
    if (!doctorToRemove) return;

    try {
      const response = await supabaseSession.functions.invoke('delete-user', {
        body: { userId: doctorToRemove.user_id },
      });

      if (response.error) throw response.error;
      
      toast.success('Doctor removed and account deleted successfully');
      setDoctorToRemove(null);
      setRemoveReason('');
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to remove doctor');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge variant="outline" className="bg-yellow-500/10 text-yellow-500 border-yellow-500/20"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
      case 'approved':
      case 'completed':
        return <Badge variant="outline" className="bg-green-500/10 text-green-500 border-green-500/20"><CheckCircle className="w-3 h-3 mr-1" />Approved</Badge>;
      case 'rejected':
        return <Badge variant="outline" className="bg-red-500/10 text-red-500 border-red-500/20"><XCircle className="w-3 h-3 mr-1" />Rejected</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (userRole !== 'admin') {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="h-12 w-12 rounded-lg bg-gradient-to-r from-primary to-accent flex items-center justify-center">
            <Shield className="h-6 w-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-3xl font-bold gradient-text">Admin Dashboard</h1>
            <p className="text-muted-foreground">Manage platform operations</p>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <Users className="h-8 w-8 text-primary" />
                <div>
                  <p className="text-2xl font-bold">{stats.totalPatients}</p>
                  <p className="text-xs text-muted-foreground">Patients</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <Stethoscope className="h-8 w-8 text-accent" />
                <div>
                  <p className="text-2xl font-bold">{stats.totalDoctors}</p>
                  <p className="text-xs text-muted-foreground">Doctors</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-8 w-8 text-yellow-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.pendingVerifications}</p>
                  <p className="text-xs text-muted-foreground">Pending</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <DollarSign className="h-8 w-8 text-green-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.pendingPayouts}</p>
                  <p className="text-xs text-muted-foreground">Payouts</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <TrendingUp className="h-8 w-8 text-blue-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.totalAppointments}</p>
                  <p className="text-xs text-muted-foreground">Appointments</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <DollarSign className="h-8 w-8 text-primary" />
                <div>
                  <p className="text-2xl font-bold">₹{stats.totalRevenue}</p>
                  <p className="text-xs text-muted-foreground">Revenue</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <Tabs defaultValue="doctors" className="space-y-6">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="doctors">
              <Stethoscope className="w-4 h-4 mr-2" />
              Doctor Verification
            </TabsTrigger>
            <TabsTrigger value="payouts">
              <DollarSign className="w-4 h-4 mr-2" />
              Payout Requests
            </TabsTrigger>
            <TabsTrigger value="patients">
              <Users className="w-4 h-4 mr-2" />
              Manage Patients
            </TabsTrigger>
          </TabsList>

          {/* Doctors Tab */}
          <TabsContent value="doctors" className="space-y-4">
            {doctors.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Stethoscope className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No doctors registered yet</p>
                </CardContent>
              </Card>
            ) : (
              doctors.map(doctor => (
                <Card key={doctor.id} className="glass">
                  <CardContent className="flex items-center justify-between p-6">
                    <div className="flex items-center gap-4">
                      <Avatar className="h-12 w-12">
                        <AvatarImage src={doctor.profiles?.avatar_url || undefined} />
                        <AvatarFallback className="bg-gradient-to-r from-primary to-accent text-primary-foreground">
                          {doctor.profiles?.full_name?.charAt(0) || 'D'}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-semibold">{doctor.profiles?.full_name || 'Unknown'}</p>
                        <p className="text-sm text-muted-foreground">{doctor.specialization}</p>
                        <p className="text-xs text-muted-foreground">License: {doctor.license_number}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      {getStatusBadge(doctor.verification_status || 'pending')}
                      {doctor.verification_status === 'pending' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedDoctor(doctor)}
                        >
                          Review
                        </Button>
                      )}
                      {doctor.verification_status === 'approved' && (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setDoctorToRemove(doctor)}
                        >
                          <UserX className="w-3 h-3 mr-1" />
                          Remove
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* Payouts Tab */}
          <TabsContent value="payouts" className="space-y-4">
            {payouts.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <DollarSign className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No payout requests</p>
                </CardContent>
              </Card>
            ) : (
              payouts.map(payout => (
                <Card key={payout.id} className="glass">
                  <CardContent className="flex items-center justify-between p-6">
                    <div>
                      <p className="font-semibold">{payout.profiles?.full_name || 'Unknown'}</p>
                      <p className="text-sm text-muted-foreground">PayPal: {payout.paypal_email}</p>
                      <p className="text-xs text-muted-foreground">
                        Requested: {format(new Date(payout.created_at), 'MMM d, yyyy')}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-lg font-bold">{payout.amount} <span className="text-sm text-muted-foreground">credits</span></p>
                        <p className="text-sm text-green-500">₹{calculateNetPayout(Number(payout.amount))} net</p>
                      </div>
                      {getStatusBadge(payout.status)}
                      {payout.status === 'pending' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedPayout(payout)}
                        >
                          Process
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* Patients Tab */}
          <TabsContent value="patients" className="space-y-4">
            {patients.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Users className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No patients registered yet</p>
                </CardContent>
              </Card>
            ) : (
              patients.map(patient => (
                <Card key={patient.id} className="glass">
                  <CardContent className="flex items-center justify-between p-6">
                    <div className="flex items-center gap-4">
                      <Avatar className="h-12 w-12">
                        <AvatarImage src={patient.profiles?.avatar_url || undefined} />
                        <AvatarFallback className="bg-gradient-to-r from-primary to-accent text-primary-foreground">
                          {patient.profiles?.full_name?.charAt(0) || 'P'}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-semibold">{patient.profiles?.full_name || 'Unknown'}</p>
                        <p className="text-sm text-muted-foreground">{patient.profiles?.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <Badge variant="outline" className="bg-green-500/10 text-green-500 border-green-500/20">
                        Active
                      </Badge>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          setSelectedPatient(patient);
                          setSuspensionReason('');
                        }}
                      >
                        <UserX className="w-3 h-3 mr-1" />
                        Remove
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* Doctor Verification Dialog */}
      <Dialog open={!!selectedDoctor} onOpenChange={() => setSelectedDoctor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Doctor Application</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Name</p>
                <p className="font-medium">{selectedDoctor?.profiles?.full_name}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Email</p>
                <p className="font-medium">{selectedDoctor?.profiles?.email}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Specialization</p>
                <p className="font-medium">{selectedDoctor?.specialization}</p>
              </div>
              <div>
                <p className="text-muted-foreground">License Number</p>
                <p className="font-medium">{selectedDoctor?.license_number}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Experience</p>
                <p className="font-medium">{selectedDoctor?.years_of_experience} years</p>
              </div>
              <div>
                <p className="text-muted-foreground">Hospital</p>
                <p className="font-medium">{selectedDoctor?.hospital_affiliation || 'N/A'}</p>
              </div>
            </div>
            <Textarea
              placeholder="Add notes (optional)"
              value={verificationNotes}
              onChange={(e) => setVerificationNotes(e.target.value)}
            />
            <p className="text-sm text-destructive">
              Warning: Rejecting will permanently delete this doctor's account.
            </p>
          </div>
          <DialogFooter>
            <Button variant="destructive" onClick={() => handleVerifyDoctor('rejected')}>
              <XCircle className="w-4 h-4 mr-2" />
              Reject
            </Button>
            <Button variant="gradient" onClick={() => handleVerifyDoctor('approved')}>
              <CheckCircle className="w-4 h-4 mr-2" />
              Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payout Processing Dialog */}
      <Dialog open={!!selectedPayout} onOpenChange={() => setSelectedPayout(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Process Payout Request</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Doctor</p>
                <p className="font-medium">{selectedPayout?.profiles?.full_name}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Credits</p>
                <p className="font-medium">{selectedPayout?.amount} credits</p>
              </div>
              <div className="col-span-2">
                <p className="text-muted-foreground">PayPal Email</p>
                <p className="font-medium">{selectedPayout?.paypal_email}</p>
              </div>
            </div>
            
            {/* Payout Breakdown */}
            <div className="p-4 rounded-lg bg-muted/50 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total value:</span>
                <span>₹{calculateTotalAmount(Number(selectedPayout?.amount || 0))}</span>
              </div>
              <div className="flex justify-between text-primary">
                <span>Platform fee (20%):</span>
                <span>+₹{calculatePlatformFee(Number(selectedPayout?.amount || 0))}</span>
              </div>
              <div className="border-t pt-2 flex justify-between font-bold text-green-500">
                <span>Doctor receives:</span>
                <span>₹{calculateNetPayout(Number(selectedPayout?.amount || 0))}</span>
              </div>
            </div>

            <Textarea
              placeholder="Add notes (optional)"
              value={payoutNotes}
              onChange={(e) => setPayoutNotes(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="destructive" onClick={() => handleProcessPayout('rejected')}>
              <XCircle className="w-4 h-4 mr-2" />
              Reject
            </Button>
            <Button variant="gradient" onClick={() => handleProcessPayout('completed')}>
              <CheckCircle className="w-4 h-4 mr-2" />
              Mark as Paid
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Patient Removal Dialog */}
      <Dialog open={!!selectedPatient} onOpenChange={() => setSelectedPatient(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Patient Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <p className="text-muted-foreground">Patient</p>
              <p className="font-medium">{selectedPatient?.profiles?.full_name}</p>
              <p className="text-sm text-muted-foreground">{selectedPatient?.profiles?.email}</p>
            </div>
            <Textarea
              placeholder="Reason for removal (required)"
              value={suspensionReason}
              onChange={(e) => setSuspensionReason(e.target.value)}
            />
            <p className="text-sm text-destructive">
              Warning: This will permanently delete the patient's account. They will need to create a new account to use the platform again.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedPatient(null)}>
              Cancel
            </Button>
            <Button 
              variant="destructive"
              onClick={() => handleSuspendPatient(true)}
              disabled={!suspensionReason.trim()}
            >
              <UserX className="w-4 h-4 mr-2" />
              Remove Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Doctor Removal Dialog */}
      <Dialog open={!!doctorToRemove} onOpenChange={() => setDoctorToRemove(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Doctor Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <p className="text-muted-foreground">Doctor</p>
              <p className="font-medium">{doctorToRemove?.profiles?.full_name}</p>
              <p className="text-sm text-muted-foreground">{doctorToRemove?.profiles?.email}</p>
              <p className="text-sm text-muted-foreground">{doctorToRemove?.specialization}</p>
            </div>
            <Textarea
              placeholder="Reason for removal (required)"
              value={removeReason}
              onChange={(e) => setRemoveReason(e.target.value)}
            />
            <p className="text-sm text-destructive">
              Warning: This will permanently delete the doctor's account, including all their profile data. They will need to create a new account and go through verification again to use the platform.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDoctorToRemove(null)}>
              Cancel
            </Button>
            <Button 
              variant="destructive"
              onClick={handleRemoveDoctor}
              disabled={!removeReason.trim()}
            >
              <UserX className="w-4 h-4 mr-2" />
              Remove Doctor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Admin;