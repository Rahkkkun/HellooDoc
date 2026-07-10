import { useNavigate } from 'react-router-dom';
import { Calendar, Video, Clock, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

export const HeroSection = () => {
  const navigate = useNavigate();
  const { user, userRole } = useAuth();

  const handleBookAppointment = () => {
    if (user) {
      navigate('/doctors');
    } else {
      navigate('/auth');
    }
  };

  const handleBrowseDoctors = () => {
    if (user) {
      navigate('/doctors');
    } else {
      navigate('/auth');
    }
  };

  const isDoctor = userRole === 'doctor';

  const features = [
    { icon: Calendar, title: 'Easy Booking', description: 'Book appointments in seconds' },
    { icon: Video, title: 'Video Consultations', description: 'Connect from anywhere' },
    { icon: Clock, title: '24/7 Available', description: 'Healthcare when you need it' },
  ];

  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden">
      {/* Background Image with Overlay */}
      <div 
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: `url('https://images.unsplash.com/photo-1631217868264-e5b90bb7e133?w=1920&h=1080&fit=crop')`,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-background/95 via-background/90 to-background/85" />
      </div>

      {/* Floating Orbs */}
      <div className="absolute top-1/4 left-1/4 w-64 h-64 rounded-full bg-primary/20 blur-3xl animate-float" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-accent/20 blur-3xl animate-float-delayed" />

      {/* Content */}
      <div className="relative container mx-auto px-4 py-32">
        <div className="max-w-4xl mx-auto text-center">
          <h1 
            className="text-4xl md:text-6xl lg:text-7xl font-bold mb-6 animate-fade-in-up"
            style={{ animationDelay: '0.1s' }}
          >
            Your Health,{' '}
            <span className="gradient-text">Our Priority</span>
          </h1>
          
          <p 
            className="text-lg md:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto animate-fade-in-up"
            style={{ animationDelay: '0.2s' }}
          >
            Connect with certified doctors for video consultations, get prescriptions, 
            and manage your health—all from the comfort of your home.
          </p>

          {/* CTA Buttons - Hide for doctors */}
          {!isDoctor && (
            <div 
              className="flex flex-col sm:flex-row gap-4 justify-center mb-16 animate-fade-in-up"
              style={{ animationDelay: '0.3s' }}
            >
              <Button 
                variant="gradient" 
                size="xl" 
                onClick={handleBookAppointment}
                className="group"
              >
                Book Appointment
                <ArrowRight className="ml-2 h-5 w-5 transition-transform group-hover:translate-x-1" />
              </Button>
              <Button 
                variant="hero" 
                size="xl" 
                onClick={handleBrowseDoctors}
              >
                Browse Doctors
              </Button>
            </div>
          )}

          {/* Doctor-specific CTA */}
          {isDoctor && (
            <div 
              className="flex justify-center mb-16 animate-fade-in-up"
              style={{ animationDelay: '0.3s' }}
            >
              <Button 
                variant="gradient" 
                size="xl" 
                onClick={() => navigate('/appointments')}
                className="group"
              >
                View My Patients
                <ArrowRight className="ml-2 h-5 w-5 transition-transform group-hover:translate-x-1" />
              </Button>
            </div>
          )}

          {/* Feature Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {features.map((feature, index) => (
              <div
                key={feature.title}
                className="glass rounded-xl p-6 hover:scale-105 transition-all duration-300 animate-fade-in-up"
                style={{ animationDelay: `${0.4 + index * 0.1}s` }}
              >
                <div className="flex items-center justify-center w-12 h-12 rounded-lg bg-gradient-to-r from-primary to-accent mx-auto mb-4">
                  <feature.icon className="h-6 w-6 text-primary-foreground" />
                </div>
                <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
