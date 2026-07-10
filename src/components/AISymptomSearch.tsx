import { useState } from 'react';
import { Sparkles, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface AIResult {
  specializations: string[];
  explanation: string;
  urgency: 'low' | 'medium' | 'high';
}

interface Props {
  onRecommend: (specializations: string[]) => void;
}

export const AISymptomSearch = ({ onRecommend }: Props) => {
  const [symptoms, setSymptoms] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIResult | null>(null);

  const handleAnalyze = async () => {
    if (symptoms.trim().length < 3) {
      toast.error('Please describe your symptoms in more detail.');
      return;
    }
    setLoading(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('ai-doctor-search', {
        body: { symptoms },
      });
      if (error) throw error;
      if (data?.error) {
        toast.error(data.error);
        return;
      }
      setResult(data as AIResult);
      onRecommend(data.specializations);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to analyze symptoms');
    } finally {
      setLoading(false);
    }
  };

  const urgencyColor: Record<string, string> = {
    low: 'bg-primary/10 text-primary',
    medium: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
    high: 'bg-destructive/10 text-destructive',
  };

  return (
    <div className="rounded-xl border border-border bg-card p-6 space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
          <Sparkles className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold">AI Symptom Search</h3>
          <p className="text-xs text-muted-foreground">
            Describe how you feel and we'll suggest the right specialist.
          </p>
        </div>
      </div>

      <Textarea
        placeholder="e.g. I've had chest pain and shortness of breath for the past 2 days..."
        value={symptoms}
        onChange={(e) => setSymptoms(e.target.value)}
        rows={4}
        maxLength={1000}
        disabled={loading}
      />

      <div className="flex justify-between items-center">
        <span className="text-xs text-muted-foreground">{symptoms.length}/1000</span>
        <Button onClick={handleAnalyze} disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 mr-2" />
              Find Doctor
            </>
          )}
        </Button>
      </div>

      {result && (
        <div className="rounded-lg bg-muted/50 p-4 space-y-3 animate-fade-in-up">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Urgency:</span>
            <span className={`text-xs px-2 py-1 rounded-full font-medium uppercase ${urgencyColor[result.urgency]}`}>
              {result.urgency}
            </span>
          </div>
          <p className="text-sm">{result.explanation}</p>
          <div className="flex flex-wrap gap-2">
            <span className="text-sm font-medium mr-1">Recommended:</span>
            {result.specializations.map((s) => (
              <Badge key={s} variant="secondary">{s}</Badge>
            ))}
          </div>
          <div className="flex items-start gap-2 text-xs text-muted-foreground pt-2 border-t border-border">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              This is not medical advice. For emergencies, contact local emergency services immediately.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
