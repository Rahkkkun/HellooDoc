import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Upload, Stethoscope, UserCircle, Trash2, DollarSign } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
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
import { DoctorAvailabilityManager } from '@/components/DoctorAvailabilityManager';

const Settings = () => {
  const navigate = useNavigate();
  const { user, profile, userRole, signOut, loading: authLoading } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [consultationFee, setConsultationFee] = useState<string>('');
  const [isUpdatingFee, setIsUpdatingFee] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
      setAvatarUrl(profile.avatar_url);
    }
  }, [profile]);

  // Fetch doctor's consultation fee
  useEffect(() => {
    const fetchDoctorProfile = async () => {
      if (user && userRole === 'doctor') {
        const { data } = await supabaseSession
          .from('doctor_profiles')
          .select('consultation_fee')
          .eq('user_id', user.id)
          .maybeSingle();
        
        if (data?.consultation_fee) {
          setConsultationFee(data.consultation_fee.toString());
        }
      }
    };
    fetchDoctorProfile();
  }, [user, userRole]);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAvatarFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setAvatarPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const uploadAvatar = async (): Promise<string | null> => {
    if (!avatarFile || !user) return avatarUrl;
    
    const fileExt = avatarFile.name.split('.').pop();
    const filePath = `${user.id}/${Date.now()}.${fileExt}`;
    
    const { error: uploadError } = await supabaseSession.storage
      .from('avatars')
      .upload(filePath, avatarFile);
    
    if (uploadError) {
      console.error('Avatar upload error:', uploadError);
      throw uploadError;
    }
    
    const { data } = supabaseSession.storage.from('avatars').getPublicUrl(filePath);
    return data.publicUrl;
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setIsUpdating(true);

    try {
      let newAvatarUrl = avatarUrl;
      if (avatarFile) {
        newAvatarUrl = await uploadAvatar();
      }

      const { error } = await supabaseSession
        .from('profiles')
        .update({
          full_name: fullName,
          phone,
          avatar_url: newAvatarUrl,
        })
        .eq('id', user.id);

      if (error) throw error;

      setAvatarUrl(newAvatarUrl);
      setAvatarFile(null);
      setAvatarPreview(null);
      toast.success('Profile updated successfully!');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update profile');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleUpdateConsultationFee = async () => {
    if (!user) return;
    
    setIsUpdatingFee(true);
    try {
      const feeValue = parseFloat(consultationFee);
      if (isNaN(feeValue) || feeValue < 0) {
        toast.error('Please enter a valid consultation fee');
        setIsUpdatingFee(false);
        return;
      }

      const { error } = await supabaseSession
        .from('doctor_profiles')
        .update({ consultation_fee: feeValue })
        .eq('user_id', user.id);

      if (error) throw error;
      toast.success('Consultation fee updated successfully!');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update consultation fee');
    } finally {
      setIsUpdatingFee(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user) return;

    setIsDeleting(true);

    try {
      // Get the current session token
      const { data: { session } } = await supabaseSession.auth.getSession();
      
      if (!session) {
        toast.error('You must be logged in to delete your account');
        return;
      }

      // Call the delete-user edge function
      const { data, error } = await supabaseSession.functions.invoke('delete-user', {
        body: { userId: user.id },
      });

      if (error) {
        console.error('Delete account error:', error);
        toast.error(error.message || 'Failed to delete account');
        return;
      }

      if (data?.error) {
        console.error('Delete account error:', data.error);
        toast.error(data.error);
        return;
      }

      // Sign out locally after successful deletion
      await signOut();
      toast.success('Account deleted successfully');
      navigate('/');
    } catch (error: any) {
      console.error('Delete account error:', error);
      toast.error(error.message || 'Failed to delete account');
    } finally {
      setIsDeleting(false);
    }
  };

  const getInitials = (name: string | null) => {
    if (!name) return 'U';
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
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 pt-24 pb-16 max-w-2xl">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold">
              Account <span className="gradient-text">Settings</span>
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage your profile and account preferences
            </p>
          </div>
        </div>

        {/* Profile Card */}
        <div className="glass rounded-2xl p-8 animate-fade-in">
          <form onSubmit={handleUpdateProfile} className="space-y-6">
            {/* Avatar */}
            <div className="flex flex-col items-center mb-8">
              <div className="relative group">
                <Avatar className="h-24 w-24">
                  <AvatarImage src={avatarPreview || avatarUrl || undefined} />
                  <AvatarFallback className="text-2xl bg-gradient-to-r from-primary to-accent text-primary-foreground">
                    {getInitials(fullName)}
                  </AvatarFallback>
                </Avatar>
                <label className="absolute inset-0 flex items-center justify-center bg-background/80 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                  <Upload className="h-6 w-6 text-foreground" />
                </label>
              </div>
              <p className="text-sm text-muted-foreground mt-2">Click to upload new photo</p>
            </div>

            {/* Role Badge */}
            <div className="flex justify-center mb-6">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary">
                {userRole === 'doctor' ? (
                  <>
                    <Stethoscope className="h-4 w-4" />
                    <span className="text-sm font-medium">Doctor Account</span>
                  </>
                ) : (
                  <>
                    <UserCircle className="h-4 w-4" />
                    <span className="text-sm font-medium">Patient Account</span>
                  </>
                )}
              </div>
            </div>

            {/* Email (disabled) */}
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={user?.email || ''}
                disabled
                className="mt-1.5 bg-muted"
              />
              <p className="text-xs text-muted-foreground mt-1">Email cannot be changed</p>
            </div>

            {/* Full Name */}
            <div>
              <Label htmlFor="fullName">Full Name</Label>
              <Input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="mt-1.5"
              />
            </div>

            {/* Phone */}
            <div>
              <Label htmlFor="phone">Phone Number</Label>
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
                className="mt-1.5"
              />
            </div>

            <Button type="submit" variant="gradient" className="w-full" disabled={isUpdating}>
              {isUpdating ? 'Updating...' : 'Update Profile'}
            </Button>
          </form>

          {/* Doctor Consultation Fee Section */}
          {userRole === 'doctor' && (
            <>
              <Separator className="my-8" />
              <div className="space-y-4">
                <div className="flex items-center gap-2 mb-4">
                  <DollarSign className="h-5 w-5 text-primary" />
                  <h3 className="text-lg font-semibold">Consultation Fee</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  Set your consultation fee per appointment. This amount will be credited to your earnings when you confirm an appointment.
                </p>
                <div className="flex gap-3">
                  <div className="flex-1">
                    <Label htmlFor="consultationFee">Fee per Session (₹)</Label>
                    <Input
                      id="consultationFee"
                      type="number"
                      min="0"
                      step="0.01"
                      value={consultationFee}
                      onChange={(e) => setConsultationFee(e.target.value)}
                      placeholder="50.00"
                      className="mt-1.5"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      onClick={handleUpdateConsultationFee}
                      disabled={isUpdatingFee}
                      variant="default"
                    >
                      {isUpdatingFee ? 'Saving...' : 'Save Fee'}
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Doctor Availability Section */}
          {userRole === 'doctor' && (
            <>
              <Separator className="my-8" />
              <DoctorAvailabilityManager />
            </>
          )}

          {/* Danger Zone */}
          <div className="mt-12 pt-8 border-t border-destructive/20">
            <h3 className="text-lg font-semibold text-destructive mb-4">Danger Zone</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Once you delete your account, there is no going back. Please be certain.
            </p>
            <Button
              variant="destructive"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Delete Account
            </Button>
          </div>
        </div>
      </main>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Account</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete your account and remove all your data from our servers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAccount}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isDeleting}
            >
              {isDeleting ? 'Deleting...' : 'Delete Account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Settings;
