import { Header } from '@/components/Header';
import { HeroSection } from '@/components/HeroSection';
import { FeaturesSection } from '@/components/FeaturesSection';
import { DoctorsPreview } from '@/components/DoctorsPreview';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/hooks/useAuth';

const Index = () => {
  const { userRole } = useAuth();
  
  return (
    <div className="min-h-screen">
      <Header />
      <main>
        <HeroSection />
        <FeaturesSection />
        {userRole !== 'doctor' && <DoctorsPreview />}
      </main>
      <Footer />
    </div>
  );
};

export default Index;
