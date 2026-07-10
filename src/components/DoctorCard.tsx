import { useState } from 'react';
import { Star, Clock, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

interface Doctor {
  user_id: string;
  specialization: string;
  years_of_experience: number | null;
  hospital_affiliation: string | null;
  bio?: string | null;
  consultation_fee: number | null;
  is_available: boolean;
  profiles: {
    full_name: string;
    avatar_url: string | null;
    email: string | null;
  } | null;
}

interface DoctorCardProps {
  doctor: Doctor;
  onBook: (doctor: Doctor) => void;
}

export const DoctorCard = ({ doctor, onBook }: DoctorCardProps) => {
  const [showDetails, setShowDetails] = useState(false);

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const doctorName = doctor.profiles?.full_name || 'Doctor';
  const doctorAvatar = doctor.profiles?.avatar_url;

  return (
    <>
      <div
        onClick={() => setShowDetails(true)}
        className="glass rounded-xl overflow-hidden cursor-pointer hover:scale-105 hover:border-primary/50 transition-all duration-300"
      >
        <div className="relative h-48 overflow-hidden">
          {doctorAvatar ? (
            <img
              src={doctorAvatar}
              alt={doctorName}
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-110"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center">
              <span className="text-4xl font-bold text-primary">
                {getInitials(doctorName)}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent" />
          {doctor.is_available && (
            <span className="absolute top-3 right-3 px-2 py-1 text-xs font-medium rounded-full bg-green-500 text-white">
              Available Now
            </span>
          )}
        </div>
        <div className="p-5">
          <h3 className="text-lg font-semibold mb-1">{doctorName}</h3>
          <p className="text-primary text-sm mb-3">{doctor.specialization}</p>
          <div className="flex items-center justify-between text-sm text-muted-foreground mb-4">
            <div className="flex items-center gap-1">
              <Star className="h-4 w-4 fill-yellow-500 text-yellow-500" />
              <span>4.5</span>
            </div>
            <div className="flex items-center gap-1">
              <Clock className="h-4 w-4" />
              <span>{doctor.years_of_experience || 0} yrs</span>
            </div>
          </div>
          <Button
            variant="gradient"
            size="sm"
            className="w-full"
            onClick={(e) => {
              e.stopPropagation();
              onBook(doctor);
            }}
          >
            Book Appointment
          </Button>
        </div>
      </div>

      {/* Detail Modal */}
      <Dialog open={showDetails} onOpenChange={setShowDetails}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="sr-only">Doctor Details</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center text-center py-4">
            <Avatar className="h-24 w-24 mb-4">
              <AvatarImage src={doctorAvatar || undefined} />
              <AvatarFallback className="text-2xl bg-gradient-to-r from-primary to-accent text-primary-foreground">
                {getInitials(doctorName)}
              </AvatarFallback>
            </Avatar>
            <h2 className="text-2xl font-bold mb-1">{doctorName}</h2>
            <p className="text-primary font-medium mb-2">{doctor.specialization}</p>
            {doctor.profiles?.email && (
              <p className="text-sm text-muted-foreground mb-4">{doctor.profiles.email}</p>
            )}
            
            <div className="flex gap-6 mb-6">
              <div className="flex items-center gap-1">
                <Star className="h-5 w-5 fill-yellow-500 text-yellow-500" />
                <span className="font-medium">4.5</span>
              </div>
              <div className="flex items-center gap-1">
                <Clock className="h-5 w-5 text-muted-foreground" />
                <span>{doctor.years_of_experience || 0} years experience</span>
              </div>
            </div>
            
            {doctor.bio && (
              <p className="text-muted-foreground mb-4">{doctor.bio}</p>
            )}
            
            {doctor.hospital_affiliation && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
                <Building2 className="h-4 w-4" />
                <span>{doctor.hospital_affiliation}</span>
              </div>
            )}
            
            {doctor.consultation_fee && (
              <p className="text-lg font-semibold text-primary mb-6">
                Consultation Fee: ₹{doctor.consultation_fee}
              </p>
            )}
            
            <Button
              variant="gradient"
              size="lg"
              className="w-full"
              onClick={() => {
                setShowDetails(false);
                onBook(doctor);
              }}
            >
              Book Video Consultation
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
