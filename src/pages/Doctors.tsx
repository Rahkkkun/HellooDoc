import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowLeft, Stethoscope, Sparkles, SlidersHorizontal, X } from 'lucide-react';
import { Header } from '@/components/Header';
import { DoctorCard } from '@/components/DoctorCard';
import { BookingDialog } from '@/components/BookingDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AdvancedDoctorFilters, FilterState, defaultFilters } from '@/components/AdvancedDoctorFilters';
import { AISymptomSearch } from '@/components/AISymptomSearch';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';

const specializations = [
  'All',
  'Cardiologist',
  'Dermatologist',
  'Pediatrician',
  'Neurologist',
  'Orthopedic',
  'Psychiatrist',
  'General Physician',
  'Other',
];

interface DoctorWithAvailability {
  id: string;
  user_id: string;
  specialization: string;
  consultation_fee: number | null;
  years_of_experience: number | null;
  verification_status: string | null;
  hospital_affiliation: string | null;
  is_available: boolean;
  profiles: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    email: string | null;
  } | null;
  availability?: {
    day_of_week: number;
    start_time: string;
    end_time: string;
  }[];
}

const Doctors = () => {
  const navigate = useNavigate();
  const { user, userRole, loading: authLoading } = useAuth();
  const [doctors, setDoctors] = useState<DoctorWithAvailability[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpecialization, setSelectedSpecialization] = useState('All');
  const [advancedFilters, setAdvancedFilters] = useState<FilterState>(defaultFilters);
  const [selectedDoctor, setSelectedDoctor] = useState<any>(null);
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [searchMode, setSearchMode] = useState<'manual' | 'ai'>('manual');
  const [aiRecommended, setAiRecommended] = useState<string[]>([]);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
    // Redirect doctors away from this page - they can't book appointments
    if (!authLoading && userRole === 'doctor') {
      navigate('/');
    }
  }, [user, userRole, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      fetchDoctors();
    }
  }, [user]);

  const fetchDoctors = async () => {
    try {
      // First fetch all doctor profiles
      const { data: doctorProfiles, error: doctorError } = await supabaseSession
        .from('doctor_profiles')
        .select('*')
        .eq('is_available', true);

      if (doctorError) throw doctorError;

      // Then fetch the corresponding profiles
      if (doctorProfiles && doctorProfiles.length > 0) {
        const userIds = doctorProfiles.map(d => d.user_id);
        const { data: profiles, error: profileError } = await supabaseSession
          .from('profiles')
          .select('id, full_name, avatar_url, email')
          .in('id', userIds);

        if (profileError) throw profileError;

        // Fetch availability for all doctors
        const { data: availability, error: availError } = await supabaseSession
          .from('doctor_availability')
          .select('doctor_id, day_of_week, start_time, end_time')
          .in('doctor_id', userIds);

        if (availError) throw availError;

        // Combine the data
        const combinedData = doctorProfiles.map(doctor => ({
          ...doctor,
          profiles: profiles?.find(p => p.id === doctor.user_id) || null,
          availability: availability?.filter(a => a.doctor_id === doctor.user_id) || [],
        }));

        setDoctors(combinedData);
      } else {
        setDoctors([]);
      }
    } catch (error) {
      console.error('Error fetching doctors:', error);
    } finally {
      setLoading(false);
    }
  };

  const matchesTimePreference = (availability: any[], preference: string) => {
    if (preference === 'any' || !availability?.length) return true;

    const timeRanges: Record<string, { start: number; end: number }> = {
      morning: { start: 7, end: 12 },
      afternoon: { start: 12, end: 17 },
      evening: { start: 17, end: 21 },
    };

    const range = timeRanges[preference];
    if (!range) return true;

    return availability.some(slot => {
      const startHour = parseInt(slot.start_time.split(':')[0]);
      const endHour = parseInt(slot.end_time.split(':')[0]);
      return startHour < range.end && endHour > range.start;
    });
  };

  const matchesDateAvailability = (availability: any[], date: Date | undefined) => {
    if (!date || !availability?.length) return true;
    const dayOfWeek = date.getDay();
    return availability.some(slot => slot.day_of_week === dayOfWeek);
  };

  const matchesExperience = (years: number | null, filter: string) => {
    if (filter === 'any' || years === null) return true;
    
    const ranges: Record<string, { min: number; max: number }> = {
      '1-5': { min: 1, max: 5 },
      '5-10': { min: 5, max: 10 },
      '10+': { min: 10, max: 100 },
    };

    const range = ranges[filter];
    if (!range) return true;

    return years >= range.min && years <= range.max;
  };

  const filteredDoctors = doctors.filter((doctor) => {
    if (searchMode === 'ai') {
      if (aiRecommended.length === 0) return false;
      return aiRecommended.some(
        (s) => s.toLowerCase() === doctor.specialization?.toLowerCase()
      );
    }

    const matchesSearch =
      doctor.profiles?.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doctor.specialization?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doctor.hospital_affiliation?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesSpecialization =
      selectedSpecialization === 'All' ||
      doctor.specialization?.toLowerCase() === selectedSpecialization.toLowerCase();

    // Advanced filters
    const matchesFee = !doctor.consultation_fee || doctor.consultation_fee <= advancedFilters.maxFee;
    const matchesTime = matchesTimePreference(doctor.availability, advancedFilters.timePreference);
    const matchesDate = matchesDateAvailability(doctor.availability, advancedFilters.date);
    const matchesExp = matchesExperience(doctor.years_of_experience, advancedFilters.minExperience);

    return matchesSearch && matchesSpecialization && matchesFee && matchesTime && matchesDate && matchesExp;
  });

  // Sort AI results by recommendation order
  const orderedDoctors = searchMode === 'ai'
    ? [...filteredDoctors].sort((a, b) => {
        const ai = aiRecommended.map((s) => s.toLowerCase());
        return ai.indexOf(a.specialization?.toLowerCase()) - ai.indexOf(b.specialization?.toLowerCase());
      })
    : filteredDoctors;

  const handleClearAdvancedFilters = () => {
    setAdvancedFilters(defaultFilters);
  };

  const handleBookDoctor = (doctor: any) => {
    setSelectedDoctor(doctor);
    setBookingDialogOpen(true);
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
      
      <main className="container mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold">
              Find <span className="gradient-text">Expert Doctors</span>
            </h1>
            <p className="text-muted-foreground mt-1">
              Book video consultations with certified healthcare professionals
            </p>
          </div>
        </div>

        {/* Search Mode Tabs */}
        <Tabs value={searchMode} onValueChange={(v) => setSearchMode(v as 'manual' | 'ai')} className="mb-6">
          <TabsList className="grid w-full sm:w-[400px] grid-cols-2">
            <TabsTrigger value="manual" className="gap-2">
              <SlidersHorizontal className="h-4 w-4" />
              Manual Search
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-2">
              <Sparkles className="h-4 w-4" />
              AI Symptom Search
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Search & Filters */}
        <div className="flex flex-col gap-4 mb-8">
          {searchMode === 'manual' ? (
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name, specialty, or hospital..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={selectedSpecialization} onValueChange={setSelectedSpecialization}>
                <SelectTrigger className="w-full sm:w-[200px]">
                  <SelectValue placeholder="Specialization" />
                </SelectTrigger>
                <SelectContent>
                  {specializations.map((spec) => (
                    <SelectItem key={spec} value={spec}>
                      {spec}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <AdvancedDoctorFilters
                filters={advancedFilters}
                onFiltersChange={setAdvancedFilters}
                onClearFilters={handleClearAdvancedFilters}
              />
            </div>
          ) : (
            <AISymptomSearch onRecommend={setAiRecommended} />
          )}
        </div>

        {/* Doctors Grid */}
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
            <p className="mt-4 text-muted-foreground">Loading doctors...</p>
          </div>
        ) : orderedDoctors.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {orderedDoctors.map((doctor, index) => (
              <div
                key={doctor.id}
                className="animate-fade-in-up"
                style={{ animationDelay: `${index * 0.1}s` }}
              >
                <DoctorCard doctor={doctor} onBook={handleBookDoctor} />
              </div>
            ))}
          </div>
        ) : searchMode === 'ai' && aiRecommended.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <Sparkles className="h-10 w-10 text-primary" />
            </div>
            <h3 className="text-xl font-semibold mb-2">Describe your symptoms above</h3>
            <p className="text-muted-foreground">
              Our AI will recommend the right specialist for you.
            </p>
          </div>
        ) : (
          <div className="text-center py-16">
            <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Stethoscope className="h-10 w-10 text-muted-foreground" />
            </div>
            <h3 className="text-xl font-semibold mb-2">No doctors found</h3>
            <p className="text-muted-foreground mb-4">
              {searchMode === 'ai'
                ? 'No doctors match the recommended specializations right now.'
                : 'Try adjusting your search or filter criteria'}
            </p>
            <Button variant="outline" onClick={() => { setSearchQuery(''); setSelectedSpecialization('All'); }}>
              Clear Filters
            </Button>
          </div>
        )}
      </main>

      <BookingDialog
        doctor={selectedDoctor}
        open={bookingDialogOpen}
        onOpenChange={setBookingDialogOpen}
      />
    </div>
  );
};

export default Doctors;
