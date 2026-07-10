import { useNavigate } from 'react-router-dom';
import { Star, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

const sampleDoctors = [
  {
    id: 1,
    name: 'Dr. Sarah Johnson',
    specialty: 'Cardiologist',
    rating: 4.9,
    experience: 12,
    image: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=400&h=400&fit=crop',
  },
  {
    id: 2,
    name: 'Dr. Michael Chen',
    specialty: 'Neurologist',
    rating: 4.8,
    experience: 15,
    image: 'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=400&h=400&fit=crop',
  },
  {
    id: 3,
    name: 'Dr. Emily Davis',
    specialty: 'Pediatrician',
    rating: 4.9,
    experience: 8,
    image: 'https://images.unsplash.com/photo-1594824476967-48c8b964273f?w=400&h=400&fit=crop',
  },
  {
    id: 4,
    name: 'Dr. James Wilson',
    specialty: 'Dermatologist',
    rating: 4.7,
    experience: 10,
    image: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?w=400&h=400&fit=crop',
  },
];

export const DoctorsPreview = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleViewAll = () => {
    if (user) {
      navigate('/doctors');
    } else {
      navigate('/auth');
    }
  };

  return (
    <section className="py-24">
      <div className="container mx-auto px-4">
        <div className="flex flex-col md:flex-row justify-between items-center mb-16">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Meet Our <span className="gradient-text">Expert Doctors</span>
            </h2>
            <p className="text-muted-foreground max-w-xl">
              Connect with experienced, certified healthcare professionals ready to help you.
            </p>
          </div>
          <Button 
            variant="gradient" 
            className="mt-6 md:mt-0 group"
            onClick={handleViewAll}
          >
            View All Doctors
            <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {sampleDoctors.map((doctor, index) => (
            <div
              key={doctor.id}
              className="glass rounded-xl overflow-hidden hover:scale-105 hover:border-primary/50 transition-all duration-300 animate-fade-in-up"
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <div className="relative h-48 overflow-hidden">
                <img
                  src={doctor.image}
                  alt={doctor.name}
                  className="w-full h-full object-cover transition-transform duration-300 hover:scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent" />
              </div>
              <div className="p-6">
                <h3 className="text-lg font-semibold mb-1">{doctor.name}</h3>
                <p className="text-primary text-sm mb-3">{doctor.specialty}</p>
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <Star className="h-4 w-4 fill-yellow-500 text-yellow-500" />
                    <span>{doctor.rating}</span>
                  </div>
                  <span>{doctor.experience} yrs exp</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
