import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Stethoscope, Upload, User, Briefcase, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

type AuthMode = 'login' | 'signup';
type UserRole = 'patient' | 'doctor';

const Auth = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [role, setRole] = useState<UserRole>('patient');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  // Form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  
  // Doctor fields
  const [specialization, setSpecialization] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [hospitalAffiliation, setHospitalAffiliation] = useState('');
  const [consultationFee, setConsultationFee] = useState('');
  const [bio, setBio] = useState('');
  
  // Patient fields
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');

  useEffect(() => {
    if (!loading && user) {
      navigate('/');
    }
  }, [user, loading, navigate]);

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

  const uploadAvatar = async (userId: string): Promise<string | null> => {
    if (!avatarFile) return null;
    
    const fileExt = avatarFile.name.split('.').pop();
    const filePath = `${userId}/${Date.now()}.${fileExt}`;
    
    const { error: uploadError } = await supabaseSession.storage
      .from('avatars')
      .upload(filePath, avatarFile);
    
    if (uploadError) {
      console.error('Avatar upload error:', uploadError);
      return null;
    }
    
    const { data } = supabaseSession.storage.from('avatars').getPublicUrl(filePath);
    return data.publicUrl;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      const { error } = await supabaseSession.auth.signInWithPassword({
        email,
        password,
      });
      
      if (error) throw error;
      toast.success('Welcome back!');
      navigate('/');
    } catch (error: any) {
      toast.error(error.message || 'Login failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      // Validate required fields
      if (role === 'doctor' && !licenseNumber) {
        throw new Error('License number is required for doctors');
      }
      
      const redirectUrl = `${window.location.origin}/`;
      
      const { data: authData, error: authError } = await supabaseSession.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: { full_name: fullName }
        }
      });
      
      if (authError) throw authError;
      if (!authData.user) throw new Error('Signup failed');
      
      const userId = authData.user.id;
      
      // Upload avatar if provided
      const avatarUrl = await uploadAvatar(userId);
      
      // Update profile with additional info
      const { error: profileError } = await supabaseSession
        .from('profiles')
        .update({
          full_name: fullName,
          phone,
          avatar_url: avatarUrl,
        })
        .eq('id', userId);
      
      if (profileError) console.error('Profile update error:', profileError);
      
      // Create user role
      const { error: roleError } = await supabaseSession
        .from('user_roles')
        .insert({ user_id: userId, role });
      
      if (roleError) throw roleError;
      
      // Create role-specific profile
      if (role === 'doctor') {
        const { error: doctorError } = await supabaseSession
          .from('doctor_profiles')
          .insert({
            user_id: userId,
            specialization,
            years_of_experience: parseInt(yearsOfExperience) || 0,
            license_number: licenseNumber,
            hospital_affiliation: hospitalAffiliation || null,
            consultation_fee: parseFloat(consultationFee) || null,
            bio: bio || null,
          });
        
        if (doctorError) throw doctorError;
      } else {
        const { error: patientError } = await supabaseSession
          .from('patient_profiles')
          .insert({
            user_id: userId,
            date_of_birth: dateOfBirth || null,
            gender: gender || null,
            address: address || null,
            emergency_contact_name: emergencyContactName || null,
            emergency_contact_phone: emergencyContactPhone || null,
            medical_history: medicalHistory || null,
          });
        
        if (patientError) throw patientError;

        // Give new patients 2 free credits (1 free consultation)
        const FREE_CREDITS = 2;
        await supabaseSession
          .from('patient_credits')
          .insert({ user_id: userId, balance: FREE_CREDITS });

        await supabaseSession
          .from('credit_transactions')
          .insert({
            user_id: userId,
            amount: FREE_CREDITS,
            type: 'welcome_bonus',
            description: 'Welcome bonus - 2 free credits for your first consultation!',
          });
      }
      
      toast.success('Account created successfully!');
      navigate('/');
    } catch (error: any) {
      toast.error(error.message || 'Signup failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-background via-background to-muted/30">
      {/* Background decorations */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-64 h-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-accent/10 blur-3xl" />
      </div>
      
      <div className="relative w-full max-w-md glass-strong rounded-2xl p-8 animate-fade-in">
        {/* Logo */}
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-r from-primary to-accent">
            <Stethoscope className="h-7 w-7 text-primary-foreground" />
          </div>
          <span className="text-2xl font-bold gradient-text">HelloDoc</span>
        </div>
        
        <h1 className="text-2xl font-bold text-center mb-2">
          {mode === 'login' ? 'Welcome Back' : 'Create Account'}
        </h1>
        <p className="text-muted-foreground text-center mb-8">
          {mode === 'login' 
            ? 'Sign in to access your account' 
            : 'Join HelloDoc Connect today'}
        </p>
        
        <form onSubmit={mode === 'login' ? handleLogin : handleSignup} className="space-y-6">
          {/* Role Selection (Signup only) */}
          {mode === 'signup' && (
            <div className="space-y-3">
              <Label>I am a</Label>
              <RadioGroup value={role} onValueChange={(v) => setRole(v as UserRole)} className="flex gap-4">
                <div className="flex-1">
                  <RadioGroupItem value="patient" id="patient" className="peer sr-only" />
                  <Label
                    htmlFor="patient"
                    className="flex flex-col items-center gap-2 p-4 rounded-xl border-2 cursor-pointer transition-all peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/5 hover:border-primary/50"
                  >
                    <User className="h-6 w-6" />
                    <span>Patient</span>
                  </Label>
                </div>
                <div className="flex-1">
                  <RadioGroupItem value="doctor" id="doctor" className="peer sr-only" />
                  <Label
                    htmlFor="doctor"
                    className="flex flex-col items-center gap-2 p-4 rounded-xl border-2 cursor-pointer transition-all peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/5 hover:border-primary/50"
                  >
                    <Briefcase className="h-6 w-6" />
                    <span>Doctor</span>
                  </Label>
                </div>
              </RadioGroup>
            </div>
          )}
          
          {/* Common Fields */}
          <div className="space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                required
                className="mt-1.5"
              />
            </div>
            
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
                className="mt-1.5"
              />
            </div>
            
            {mode === 'signup' && (
              <>
                <div>
                  <Label htmlFor="fullName">Full Name</Label>
                  <Input
                    id="fullName"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="John Doe"
                    required
                    className="mt-1.5"
                  />
                </div>
                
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
                
                {/* Avatar Upload */}
                <div>
                  <Label>Profile Photo (Optional)</Label>
                  <div className="mt-1.5 flex items-center gap-4">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Preview" className="w-16 h-16 rounded-full object-cover" />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                        <User className="h-8 w-8 text-muted-foreground" />
                      </div>
                    )}
                    <label className="cursor-pointer">
                      <Input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarChange}
                        className="hidden"
                      />
                      <Button type="button" variant="outline" size="sm" asChild>
                        <span>
                          <Upload className="mr-2 h-4 w-4" />
                          Upload
                        </span>
                      </Button>
                    </label>
                  </div>
                </div>
                
                {/* Doctor-specific fields */}
                {role === 'doctor' && (
                  <>
                    <div>
                      <Label htmlFor="specialization">Specialization</Label>
                      <Input
                        id="specialization"
                        type="text"
                        value={specialization}
                        onChange={(e) => setSpecialization(e.target.value)}
                        placeholder="e.g., Cardiologist"
                        required
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="yearsOfExperience">Years of Experience</Label>
                      <Input
                        id="yearsOfExperience"
                        type="number"
                        value={yearsOfExperience}
                        onChange={(e) => setYearsOfExperience(e.target.value)}
                        placeholder="10"
                        min="0"
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="licenseNumber">Medical License Number *</Label>
                      <Input
                        id="licenseNumber"
                        type="text"
                        value={licenseNumber}
                        onChange={(e) => setLicenseNumber(e.target.value)}
                        placeholder="MED-123456"
                        required
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="hospitalAffiliation">Hospital/Clinic Affiliation</Label>
                      <Input
                        id="hospitalAffiliation"
                        type="text"
                        value={hospitalAffiliation}
                        onChange={(e) => setHospitalAffiliation(e.target.value)}
                        placeholder="City General Hospital"
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="consultationFee">Consultation Fee (₹)</Label>
                      <Input
                        id="consultationFee"
                        type="number"
                        value={consultationFee}
                        onChange={(e) => setConsultationFee(e.target.value)}
                        placeholder="100"
                        min="0"
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="bio">Bio</Label>
                      <Textarea
                        id="bio"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Tell patients about yourself..."
                        className="mt-1.5"
                      />
                    </div>
                  </>
                )}
                
                {/* Patient-specific fields */}
                {role === 'patient' && (
                  <>
                    <div>
                      <Label htmlFor="dateOfBirth">Date of Birth</Label>
                      <Input
                        id="dateOfBirth"
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label>Gender</Label>
                      <RadioGroup value={gender} onValueChange={setGender} className="flex gap-4 mt-1.5">
                        <div className="flex items-center gap-2">
                          <RadioGroupItem value="Male" id="male" />
                          <Label htmlFor="male" className="cursor-pointer">Male</Label>
                        </div>
                        <div className="flex items-center gap-2">
                          <RadioGroupItem value="Female" id="female" />
                          <Label htmlFor="female" className="cursor-pointer">Female</Label>
                        </div>
                        <div className="flex items-center gap-2">
                          <RadioGroupItem value="Other" id="other" />
                          <Label htmlFor="other" className="cursor-pointer">Other</Label>
                        </div>
                      </RadioGroup>
                    </div>
                    
                    <div>
                      <Label htmlFor="address">Address</Label>
                      <Textarea
                        id="address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Your address"
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="emergencyContactName">Emergency Contact Name</Label>
                      <Input
                        id="emergencyContactName"
                        type="text"
                        value={emergencyContactName}
                        onChange={(e) => setEmergencyContactName(e.target.value)}
                        placeholder="Jane Doe"
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="emergencyContactPhone">Emergency Contact Phone</Label>
                      <Input
                        id="emergencyContactPhone"
                        type="tel"
                        value={emergencyContactPhone}
                        onChange={(e) => setEmergencyContactPhone(e.target.value)}
                        placeholder="+1 (555) 000-0000"
                        className="mt-1.5"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="medicalHistory">Medical History</Label>
                      <Textarea
                        id="medicalHistory"
                        value={medicalHistory}
                        onChange={(e) => setMedicalHistory(e.target.value)}
                        placeholder="Any allergies, chronic conditions, or past surgeries..."
                        className="mt-1.5"
                      />
                    </div>
                  </>
                )}
              </>
            )}
          </div>
          
          <Button type="submit" variant="gradient" className="w-full" size="lg" disabled={isSubmitting}>
            {isSubmitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </Button>
        </form>
        
        <div className="mt-6 text-center">
          <p className="text-muted-foreground">
            {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              className="text-primary hover:underline font-medium"
            >
              {mode === 'login' ? 'Sign Up' : 'Sign In'}
            </button>
          </p>
        </div>

        {mode === 'login' && (
          <>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">Or</span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => navigate('/admin/login')}
            >
              <Shield className="mr-2 h-4 w-4" />
              Login as Admin
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default Auth;
