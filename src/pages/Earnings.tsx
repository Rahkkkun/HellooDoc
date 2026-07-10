import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coins, TrendingUp, Clock, CheckCircle, ArrowLeft, Wallet, DollarSign, Info } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  CREDIT_VALUE,
  PLATFORM_FEE_PER_CREDIT,
  DOCTOR_EARNINGS_PER_CREDIT,
  calculateTotalAmount,
  calculatePlatformFee,
  calculateNetPayout,
} from '@/lib/creditConstants';

interface PayoutRequest {
  id: string;
  amount: number;
  paypal_email: string;
  status: string;
  created_at: string;
}

const Earnings = () => {
  const navigate = useNavigate();
  const { user, userRole, loading: authLoading } = useAuth();
  const [creditBalance, setCreditBalance] = useState(0);
  const [pendingCredits, setPendingCredits] = useState(0);
  const [withdrawnCredits, setWithdrawnCredits] = useState(0);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [payoutDialogOpen, setPayoutDialogOpen] = useState(false);
  const [paypalEmail, setPaypalEmail] = useState('');

  useEffect(() => {
    if (!authLoading && (!user || userRole !== 'doctor')) {
      navigate('/');
    }
  }, [user, userRole, authLoading, navigate]);

  useEffect(() => {
    if (user && userRole === 'doctor') {
      fetchEarnings();
    }
  }, [user, userRole]);

  const fetchEarnings = async () => {
    try {
      // Fetch doctor's credit balance
      const { data: creditData } = await supabaseSession
        .from('doctor_credits')
        .select('balance')
        .eq('doctor_id', user?.id)
        .maybeSingle();

      setCreditBalance(creditData?.balance || 0);

      // Calculate pending from payout requests
      const { data: payoutData } = await supabaseSession
        .from('payout_requests')
        .select('*')
        .eq('doctor_id', user?.id)
        .order('created_at', { ascending: false });

      setPayouts(payoutData || []);

      const pending = payoutData?.filter(p => p.status === 'pending').reduce((sum, p) => sum + Number(p.amount), 0) || 0;
      const withdrawn = payoutData?.filter(p => p.status === 'completed').reduce((sum, p) => sum + Number(p.amount), 0) || 0;
      
      setPendingCredits(pending);
      setWithdrawnCredits(withdrawn);

      // Get saved PayPal email from doctor profile
      const { data: doctorProfile } = await supabaseSession
        .from('doctor_profiles')
        .select('paypal_email')
        .eq('user_id', user?.id)
        .maybeSingle();

      if (doctorProfile?.paypal_email) {
        setPaypalEmail(doctorProfile.paypal_email);
      }
    } catch (error) {
      console.error('Error fetching earnings:', error);
    } finally {
      setLoading(false);
    }
  };

  const hasPendingPayout = payouts.some(p => p.status === 'pending');

  const handleRequestPayout = async () => {
    if (!paypalEmail.trim()) {
      toast.error('Please enter your PayPal email');
      return;
    }

    if (creditBalance < 1) {
      toast.error('Minimum 1 credit required for payout');
      return;
    }

    if (hasPendingPayout) {
      toast.error('You already have a pending payout request');
      return;
    }

    try {
      // Save PayPal email to profile
      await supabaseSession
        .from('doctor_profiles')
        .update({ paypal_email: paypalEmail })
        .eq('user_id', user?.id);

      const creditsToWithdraw = creditBalance;

      // Create payout request for ALL available credits
      const { error } = await supabaseSession
        .from('payout_requests')
        .insert({
          doctor_id: user?.id,
          amount: creditsToWithdraw, // Store credits, not dollars
          paypal_email: paypalEmail,
        });

      if (error) throw error;

      toast.success(`Payout request submitted! Awaiting admin approval.`);
      setPayoutDialogOpen(false);
      fetchEarnings();
    } catch (error: any) {
      toast.error(error.message || 'Failed to submit payout request');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge variant="outline" className="bg-yellow-500/10 text-yellow-500 border-yellow-500/20"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
      case 'processing':
        return <Badge variant="outline" className="bg-blue-500/10 text-blue-500 border-blue-500/20"><Clock className="w-3 h-3 mr-1" />Processing</Badge>;
      case 'completed':
        return <Badge variant="outline" className="bg-green-500/10 text-green-500 border-green-500/20"><CheckCircle className="w-3 h-3 mr-1" />Completed</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Calculate dollar values
  const totalCredits = creditBalance + pendingCredits + withdrawnCredits;
  const availableDollars = calculateNetPayout(creditBalance);
  const pendingDollars = calculateNetPayout(pendingCredits);
  const withdrawnDollars = calculateNetPayout(withdrawnCredits);
  const totalDollars = calculateNetPayout(totalCredits);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold gradient-text">My Earnings</h1>
            <p className="text-muted-foreground">Track your consultation earnings and request payouts</p>
          </div>
        </div>

        {/* Credit System Info */}
        <Card className="glass mb-6 border-primary/20">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <Info className="h-5 w-5 text-primary mt-0.5" />
              <div className="text-sm">
                <p className="font-medium mb-1">Credit System</p>
                <p className="text-muted-foreground">
                  1 Credit = ₹{CREDIT_VALUE} total value • Platform Fee: ₹{PLATFORM_FEE_PER_CREDIT}/credit • Your Earnings: ₹{DOCTOR_EARNINGS_PER_CREDIT}/credit
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <Coins className="h-8 w-8 text-primary" />
                <div>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="text-2xl font-bold cursor-help">{totalCredits} <span className="text-sm">credits</span></p>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>≈ ₹{totalDollars} net earnings</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  <p className="text-xs text-muted-foreground">Total Earned</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <Wallet className="h-8 w-8 text-green-500" />
                <div>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="text-2xl font-bold cursor-help">{creditBalance} <span className="text-sm">credits</span></p>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>≈ ₹{availableDollars} net payout</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  <p className="text-xs text-muted-foreground">Available</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <Clock className="h-8 w-8 text-yellow-500" />
                <div>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="text-2xl font-bold cursor-help">{pendingCredits} <span className="text-sm">credits</span></p>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>≈ ₹{pendingDollars} pending</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  <p className="text-xs text-muted-foreground">Pending Payout</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <TrendingUp className="h-8 w-8 text-blue-500" />
                <div>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="text-2xl font-bold cursor-help">₹{withdrawnDollars}</p>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>{withdrawnCredits} credits withdrawn</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  <p className="text-xs text-muted-foreground">Withdrawn</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Withdraw Button */}
        <Card className="glass mb-8">
          <CardContent className="flex items-center justify-between p-6">
            <div>
              <p className="font-semibold">Request Payout</p>
              <p className="text-sm text-muted-foreground">
                Available: {creditBalance} credits (₹{availableDollars} after platform fee)
              </p>
              {hasPendingPayout && (
                <p className="text-xs text-yellow-500 mt-1">You have a pending payout request</p>
              )}
            </div>
            <Button 
              variant="gradient" 
              onClick={() => setPayoutDialogOpen(true)}
              disabled={creditBalance < 1 || hasPendingPayout}
            >
              <Wallet className="w-4 h-4 mr-2" />
              Withdraw All
            </Button>
          </CardContent>
        </Card>

        {/* Payout History */}
        <h2 className="text-xl font-semibold mb-4">Payout History</h2>
        <Card className="glass">
          <CardContent className="p-0">
            {payouts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <DollarSign className="h-12 w-12 mb-4 opacity-50" />
                <p>No payout requests yet</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {payouts.map((payout) => {
                  const credits = Number(payout.amount);
                  const netPayout = calculateNetPayout(credits);
                  const platformFee = calculatePlatformFee(credits);
                  return (
                    <div key={payout.id} className="flex items-center justify-between p-4">
                      <div>
                        <p className="font-medium">{credits} credits</p>
                        <p className="text-sm text-green-500">₹{netPayout} net payout</p>
                        <p className="text-xs text-muted-foreground">Platform fee: ₹{platformFee}</p>
                        <p className="text-xs text-muted-foreground">{payout.paypal_email}</p>
                      </div>
                      <div className="text-right flex items-center gap-4">
                        {getStatusBadge(payout.status)}
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(payout.created_at), 'MMM d, yyyy')}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Payout Request Dialog */}
      <Dialog open={payoutDialogOpen} onOpenChange={setPayoutDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Payout</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {/* Payout Breakdown */}
            <div className="p-4 rounded-lg bg-muted/50 space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Credits to withdraw:</span>
                <span className="font-medium">{creditBalance} credits</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total value:</span>
                <span>₹{calculateTotalAmount(creditBalance)}</span>
              </div>
              <div className="flex justify-between text-red-500">
                <span>Platform fee (20%):</span>
                <span>-₹{calculatePlatformFee(creditBalance)}</span>
              </div>
              <div className="border-t pt-2 flex justify-between font-bold text-green-500">
                <span>Net payout:</span>
                <span>₹{calculateNetPayout(creditBalance)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="paypalEmail">PayPal Email</Label>
              <Input
                id="paypalEmail"
                type="email"
                placeholder="your@email.com"
                value={paypalEmail}
                onChange={(e) => setPaypalEmail(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayoutDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="gradient" onClick={handleRequestPayout}>
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Earnings;