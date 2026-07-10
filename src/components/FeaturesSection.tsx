import { Shield, MessageSquare, FileText, Bell, Heart, Users } from 'lucide-react';

const features = [
  {
    icon: Shield,
    title: 'Secure & Private',
    description: 'Your health data is encrypted and protected with enterprise-grade security.',
  },
  {
    icon: MessageSquare,
    title: 'Real-time Chat',
    description: 'Message your doctor anytime and get quick responses to your health queries.',
  },
  {
    icon: FileText,
    title: 'Digital Prescriptions',
    description: 'Receive and manage your prescriptions digitally, no more paper hassle.',
  },
  {
    icon: Bell,
    title: 'Smart Reminders',
    description: 'Never miss a medication or appointment with intelligent notifications.',
  },
  {
    icon: Heart,
    title: 'Health Records',
    description: 'Keep all your medical history in one place, accessible anytime.',
  },
  {
    icon: Users,
    title: 'Family Care',
    description: 'Manage health profiles for your entire family from a single account.',
  },
];

export const FeaturesSection = () => {
  return (
    <section className="py-24 bg-muted/30">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">
            Why Choose <span className="gradient-text">HelloDoc</span>?
          </h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            Experience healthcare reimagined with features designed to make your life easier.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <div
              key={feature.title}
              className="glass rounded-xl p-8 hover:scale-105 hover:border-primary/50 transition-all duration-300 animate-fade-in-up"
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <div className="flex items-center justify-center w-14 h-14 rounded-xl bg-gradient-to-r from-primary/20 to-accent/20 mb-6">
                <feature.icon className="h-7 w-7 text-primary" />
              </div>
              <h3 className="text-xl font-semibold mb-3">{feature.title}</h3>
              <p className="text-muted-foreground">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
