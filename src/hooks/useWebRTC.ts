import { useRef, useState, useCallback, useEffect } from 'react';
import { supabaseSession } from '@/lib/supabaseSessionClient';
import { RealtimeChannel } from '@supabase/supabase-js';

interface UseWebRTCProps {
  appointmentId: string;
  userId: string;
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
}

interface SignalingMessage {
  type: 'offer' | 'answer' | 'ice-candidate' | 'ready';
  payload?: RTCSessionDescriptionInit | RTCIceCandidateInit;
  from: string;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ],
};

export const useWebRTC = ({
  appointmentId,
  userId,
  onRemoteStream,
  onConnectionStateChange,
}: UseWebRTCProps) => {
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const isNegotiatingRef = useRef(false);
  const makingOfferRef = useRef(false);
  const [isConnected, setIsConnected] = useState(false);

  const sendSignal = useCallback((message: SignalingMessage) => {
    const channel = channelRef.current;
    if (channel) {
      console.log('Sending signal:', message.type);
      channel.send({
        type: 'broadcast',
        event: 'signaling',
        payload: message,
      });
    } else {
      console.warn('Cannot send signal, channel not ready');
    }
  }, []);

  const createPeerConnection = useCallback(() => {
    if (peerConnectionRef.current) {
      console.log('Peer connection already exists');
      return peerConnectionRef.current;
    }

    console.log('Creating peer connection...');
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        console.log('Sending ICE candidate');
        sendSignal({
          type: 'ice-candidate',
          payload: event.candidate.toJSON(),
          from: userId,
        });
      }
    };

    pc.ontrack = (event) => {
      console.log('Received remote track:', event.track.kind);
      if (event.streams[0]) {
        console.log('Setting remote stream with tracks:', event.streams[0].getTracks().length);
        onRemoteStream(event.streams[0]);
      }
    };

    pc.onconnectionstatechange = () => {
      console.log('Connection state:', pc.connectionState);
      onConnectionStateChange(pc.connectionState);
      setIsConnected(pc.connectionState === 'connected');
    };

    pc.oniceconnectionstatechange = () => {
      console.log('ICE connection state:', pc.iceConnectionState);
    };

    pc.onicegatheringstatechange = () => {
      console.log('ICE gathering state:', pc.iceGatheringState);
    };

    pc.onnegotiationneeded = async () => {
      console.log('Negotiation needed');
      if (makingOfferRef.current || pc.signalingState !== 'stable') {
        console.log('Skipping negotiation - already in progress or not stable');
        return;
      }
      
      try {
        makingOfferRef.current = true;
        console.log('Creating offer from negotiation...');
        const offer = await pc.createOffer();
        
        if (pc.signalingState !== 'stable') {
          console.log('Signaling state changed during offer creation, aborting');
          return;
        }
        
        await pc.setLocalDescription(offer);
        sendSignal({
          type: 'offer',
          payload: pc.localDescription!,
          from: userId,
        });
      } catch (error) {
        console.error('Error in negotiation:', error);
      } finally {
        makingOfferRef.current = false;
      }
    };

    peerConnectionRef.current = pc;
    return pc;
  }, [userId, onRemoteStream, onConnectionStateChange, sendSignal]);

  const handleSignalingMessage = useCallback(
    async (message: SignalingMessage) => {
      if (message.from === userId) return;

      console.log('Received signaling message:', message.type, 'from:', message.from);
      
      let pc = peerConnectionRef.current;
      
      if (!pc) {
        console.log('No peer connection exists, creating one...');
        pc = createPeerConnection();
        
        // Add local tracks
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => {
            const alreadySendingKind = pc!.getSenders().some((sender) => sender.track?.kind === track.kind);
            if (alreadySendingKind) {
              console.log('Skipping duplicate local track on new PC:', track.kind);
              return;
            }

            console.log('Adding local track to new PC:', track.kind);
            pc!.addTrack(track, localStreamRef.current!);
          });
        }
      }

      try {
        if (message.type === 'ready') {
          // Other peer is ready, if we have higher userId we create offer
          if (userId > message.from) {
            console.log('Other peer ready, we have higher ID, creating offer...');
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal({
              type: 'offer',
              payload: pc.localDescription!,
              from: userId,
            });
          }
        } else if (message.type === 'offer') {
          console.log('Received offer, current signaling state:', pc.signalingState);
          
          // Handle offer collision (glare)
          const offerCollision = makingOfferRef.current || pc.signalingState !== 'stable';
          const isPolite = userId < message.from; // Lower ID is polite
          
          if (offerCollision && !isPolite) {
            console.log('Offer collision detected, we are impolite, ignoring offer');
            return;
          }
          
          if (offerCollision && isPolite) {
            console.log('Offer collision detected, we are polite, rolling back');
            await pc.setLocalDescription({ type: 'rollback' });
          }
          
          await pc.setRemoteDescription(new RTCSessionDescription(message.payload as RTCSessionDescriptionInit));
          
          // Process pending ICE candidates
          for (const candidate of pendingCandidatesRef.current) {
            console.log('Adding pending ICE candidate');
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          }
          pendingCandidatesRef.current = [];

          console.log('Creating answer...');
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          
          sendSignal({
            type: 'answer',
            payload: pc.localDescription!,
            from: userId,
          });
        } else if (message.type === 'answer') {
          console.log('Received answer, current signaling state:', pc.signalingState);
          
          if (pc.signalingState !== 'have-local-offer') {
            console.log('Not in have-local-offer state, ignoring answer');
            return;
          }
          
          await pc.setRemoteDescription(new RTCSessionDescription(message.payload as RTCSessionDescriptionInit));
          
          // Process pending ICE candidates
          for (const candidate of pendingCandidatesRef.current) {
            console.log('Adding pending ICE candidate');
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          }
          pendingCandidatesRef.current = [];
        } else if (message.type === 'ice-candidate') {
          if (message.payload) {
            if (pc.remoteDescription && pc.remoteDescription.type) {
              console.log('Adding ICE candidate immediately');
              await pc.addIceCandidate(new RTCIceCandidate(message.payload as RTCIceCandidateInit));
            } else {
              console.log('Queueing ICE candidate');
              pendingCandidatesRef.current.push(message.payload as RTCIceCandidateInit);
            }
          }
        }
      } catch (error) {
        console.error('Error handling signaling message:', error);
      }
    },
    [userId, createPeerConnection, sendSignal]
  );

  const initializeCall = useCallback(
    async (localStream: MediaStream) => {
      console.log('Initializing call with local stream...');
      localStreamRef.current = localStream;

      // Create peer connection first
      const pc = createPeerConnection();

      // Add local tracks to peer connection
      localStream.getTracks().forEach((track) => {
        const alreadySendingKind = pc.getSenders().some((sender) => sender.track?.kind === track.kind);
        if (alreadySendingKind) {
          console.log('Skipping duplicate local track:', track.kind);
          return;
        }

        console.log('Adding local track:', track.kind);
        pc.addTrack(track, localStream);
      });

      // Set up Supabase Realtime channel for signaling
      const channel = supabaseSession.channel(`video-call-${appointmentId}`, {
        config: {
          broadcast: { self: false },
        },
      });

      channel.on('broadcast', { event: 'signaling' }, ({ payload }) => {
        handleSignalingMessage(payload as SignalingMessage);
      });

      // Subscribe and wait for subscription to complete
      channel.subscribe((status) => {
        console.log('Channel status:', status);
        if (status === 'SUBSCRIBED') {
          channelRef.current = channel;
          
          // Announce we're ready after a short delay
          setTimeout(() => {
            console.log('Announcing ready...');
            // Send directly through the channel since ref might not be updated yet
            channel.send({
              type: 'broadcast',
              event: 'signaling',
              payload: {
                type: 'ready',
                from: userId,
              },
            });
          }, 500);
        }
      });
    },
    [appointmentId, userId, createPeerConnection, handleSignalingMessage]
  );

  const toggleAudio = useCallback((enabled: boolean) => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }, []);

  const toggleVideo = useCallback((enabled: boolean) => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
      });
    }
  }, []);

  const cleanup = useCallback(() => {
    console.log('Cleaning up WebRTC...');
    
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    if (channelRef.current) {
      supabaseSession.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    pendingCandidatesRef.current = [];
    isNegotiatingRef.current = false;
    makingOfferRef.current = false;
    setIsConnected(false);
  }, []);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  return {
    initializeCall,
    toggleAudio,
    toggleVideo,
    cleanup,
    isConnected,
  };
};
