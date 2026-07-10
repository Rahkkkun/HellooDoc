import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Video, Mic, MicOff, VideoOff, Phone, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { useAuth } from '@/hooks/useAuth';
import { useWebRTC } from '@/hooks/useWebRTC';
import { toast } from 'sonner';

const VideoCall = () => {
  const { appointmentId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [appointment, setAppointment] = useState<any>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState>('new');
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [hasLocalStream, setHasLocalStream] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const callStartedRef = useRef(false);

  const handleRemoteStream = useCallback((stream: MediaStream) => {
    console.log('Setting remote stream with', stream.getTracks().length, 'tracks');
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.volume = 0.75;
      remoteVideoRef.current.play().catch((e) => console.log('Remote video autoplay:', e));
      setHasRemoteStream(true);

      // Also listen for track events to ensure video plays
      stream.onaddtrack = () => {
        console.log('Track added to remote stream');
      };
    }
  }, []);

  const handleConnectionStateChange = useCallback((state: RTCPeerConnectionState) => {
    setConnectionState(state);
    if (state === 'connected') {
      toast.success('Connected to the other participant!');
    } else if (state === 'disconnected' || state === 'failed') {
      toast.error('Connection lost. Please try rejoining.');
    }
  }, []);

  const { initializeCall, toggleAudio, toggleVideo, cleanup, isConnected } = useWebRTC({
    appointmentId: appointmentId || '',
    userId: user?.id || '',
    onRemoteStream: handleRemoteStream,
    onConnectionStateChange: handleConnectionStateChange,
  });

  // Attach local stream to the preview video once the element exists.
  // (We can get the stream before the UI finishes loading.)
  useEffect(() => {
    if (!localStream || !localVideoRef.current) return;

    localVideoRef.current.srcObject = localStream;
    localVideoRef.current.play().catch((e) => console.log('Local video autoplay:', e));
    setHasLocalStream(true);
  }, [localStream]);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user && appointmentId) {
      fetchAppointment();
    }

    return () => {
      cleanup();
      setLocalStream(null);
      setHasLocalStream(false);
    };
  }, [user, appointmentId]);

  const fetchAppointment = async () => {
    try {
      const { data, error } = await supabaseSession
        .from('appointments')
        .select('*')
        .eq('id', appointmentId)
        .single();

      if (error) throw error;

      if (data.status !== 'confirmed') {
        toast.error('This appointment is not confirmed yet');
        navigate('/appointments');
        return;
      }

      if (data.patient_id !== user?.id && data.doctor_id !== user?.id) {
        toast.error('You are not authorized to join this call');
        navigate('/appointments');
        return;
      }

      setAppointment(data);
      await startCall();
    } catch (error) {
      console.error('Error fetching appointment:', error);
      toast.error('Failed to load appointment');
      navigate('/appointments');
    } finally {
      setLoading(false);
    }
  };

  const startCall = async () => {
    if (callStartedRef.current) return;
    callStartedRef.current = true;

    try {
      console.log('Starting call, getting user media...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: {
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: false },
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48000 },
        },
      });

      await Promise.all(
        stream.getAudioTracks().map((track) =>
          track.applyConstraints({
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: false },
            channelCount: { ideal: 1 },
          }).catch((e) => console.log('Audio constraint fallback:', e))
        )
      );

      console.log('Got local stream with tracks:', stream.getTracks().map((t) => t.kind).join(', '));

      // Save stream first; UI might not be mounted yet.
      setLocalStream(stream);
      setHasLocalStream(true);

      await initializeCall(stream);
      toast.success('Camera and microphone connected');
    } catch (error) {
      callStartedRef.current = false;
      console.error('Error accessing media devices:', error);
      toast.error('Failed to access camera/microphone. Please check permissions.');
    }
  };

  const handleToggleMute = () => {
    const newMuteState = !isMuted;
    setIsMuted(newMuteState);
    toggleAudio(!newMuteState);
  };

  const handleToggleVideo = () => {
    const newVideoState = !isVideoOff;
    setIsVideoOff(newVideoState);
    toggleVideo(!newVideoState);
  };

  const creditDoctorForCompletedCall = async () => {
    if (!appointment) return;
    try {
      // Only credit once — check for an existing earning for this appointment
      const { data: existing } = await supabaseSession
        .from('doctor_earnings')
        .select('id')
        .eq('appointment_id', appointment.id)
        .maybeSingle();

      if (existing) return;

      const { data: doctorProfile } = await supabaseSession
        .from('doctor_profiles')
        .select('consultation_fee')
        .eq('user_id', appointment.doctor_id)
        .maybeSingle();

      const consultationFee = doctorProfile?.consultation_fee || 50;

      const { data: existingCredits } = await supabaseSession
        .from('doctor_credits')
        .select('balance')
        .eq('doctor_id', appointment.doctor_id)
        .maybeSingle();

      if (existingCredits) {
        await supabaseSession
          .from('doctor_credits')
          .update({ balance: existingCredits.balance + consultationFee })
          .eq('doctor_id', appointment.doctor_id);
      } else {
        await supabaseSession
          .from('doctor_credits')
          .insert({ doctor_id: appointment.doctor_id, balance: consultationFee });
      }

      await supabaseSession
        .from('doctor_earnings')
        .insert({
          doctor_id: appointment.doctor_id,
          appointment_id: appointment.id,
          amount: consultationFee,
          status: 'pending',
        });

      await supabaseSession
        .from('appointments')
        .update({ status: 'completed' })
        .eq('id', appointment.id);

      if (user?.id === appointment.doctor_id) {
        toast.success(`Consultation complete! ₹${consultationFee} added to your earnings.`);
      }
    } catch (err) {
      console.error('Error crediting doctor after call:', err);
    }
  };

  const handleEndCall = async () => {
    cleanup();
    await creditDoctorForCompletedCall();
    navigate('/appointments');
  };

  const getConnectionStatusText = () => {
    switch (connectionState) {
      case 'new':
      case 'connecting':
        return 'Connecting...';
      case 'connected':
        return 'Connected';
      case 'disconnected':
        return 'Disconnected';
      case 'failed':
        return 'Connection failed';
      case 'closed':
        return 'Call ended';
      default:
        return 'Waiting...';
    }
  };

  const getConnectionStatusColor = () => {
    switch (connectionState) {
      case 'connected':
        return 'text-green-500';
      case 'disconnected':
      case 'failed':
        return 'text-red-500';
      default:
        return 'text-yellow-500';
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading video call...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="bg-card border-b border-border px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/appointments')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <Video className="h-5 w-5 text-primary" />
            <span className="font-semibold">Video Consultation</span>
          </div>
        </div>
        <div className={`flex items-center gap-2 ${getConnectionStatusColor()}`}>
          <Users className="h-4 w-4" />
          <span className="text-sm font-medium">{getConnectionStatusText()}</span>
        </div>
      </header>

      {/* Video Container */}
      <div className="flex-1 relative bg-muted">
        {/* Remote Video (full screen) */}
        <div className="absolute inset-0 flex items-center justify-center">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`w-full h-full object-cover ${hasRemoteStream ? '' : 'hidden'}`}
          />
          {!hasRemoteStream && (
            <div className="text-center text-muted-foreground">
              <Video className="h-16 w-16 mx-auto mb-4 opacity-50" />
              <p className="text-lg">Waiting for the other participant to join...</p>
              <p className="text-sm mt-2">
                Share this appointment with the other participant
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <div className="animate-pulse h-2 w-2 rounded-full bg-primary"></div>
                <div className="animate-pulse h-2 w-2 rounded-full bg-primary" style={{ animationDelay: '0.2s' }}></div>
                <div className="animate-pulse h-2 w-2 rounded-full bg-primary" style={{ animationDelay: '0.4s' }}></div>
              </div>
            </div>
          )}
        </div>

        {/* Local Video (Picture-in-Picture) */}
        <div className="absolute bottom-24 right-4 w-48 h-36 bg-card rounded-lg overflow-hidden shadow-lg border border-border z-10">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${isVideoOff || !hasLocalStream ? 'hidden' : ''}`}
          />
          {(isVideoOff || !hasLocalStream) && (
            <div className="w-full h-full flex items-center justify-center bg-muted">
              {isVideoOff ? (
                <VideoOff className="h-8 w-8 text-muted-foreground" />
              ) : (
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
              )}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-card/90 backdrop-blur-sm rounded-full px-6 py-3 shadow-lg border border-border">
          <Button
            variant={isMuted ? 'destructive' : 'secondary'}
            size="icon"
            className="rounded-full h-12 w-12"
            onClick={handleToggleMute}
          >
            {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </Button>

          <Button
            variant={isVideoOff ? 'destructive' : 'secondary'}
            size="icon"
            className="rounded-full h-12 w-12"
            onClick={handleToggleVideo}
          >
            {isVideoOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
          </Button>

          <Button
            variant="destructive"
            size="icon"
            className="rounded-full h-12 w-12"
            onClick={handleEndCall}
          >
            <Phone className="h-5 w-5 rotate-[135deg]" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default VideoCall;
