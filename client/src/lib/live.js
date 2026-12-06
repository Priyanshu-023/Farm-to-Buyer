// Live updates over Socket.IO (FR6). Events refresh the matching TanStack Query caches.
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { API_URL, tokenStore } from './api';
import { useAuth } from './auth';

let socket = null;

export function disconnectLive() {
  socket?.disconnect();
  socket = null;
}

// Mounted once in the layout for logged-in users.
export function useLiveUpdates() {
  const { user } = useAuth();
  const qc = useQueryClient();

  useEffect(() => {
    if (!user) return undefined;
    socket = io(API_URL || undefined, { auth: { token: tokenStore.get() }, transports: ['websocket', 'polling'] });
    socket.on('notification', (n) => {
      toast(n.body, { icon: '🔔' });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      if (n.type === 'demand') qc.invalidateQueries({ queryKey: ['demands'] });
      if (n.type === 'account') qc.invalidateQueries({ queryKey: ['me'] });
    });
    socket.on('order:update', (o) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['order', o._id] });
      qc.invalidateQueries({ queryKey: ['listings'] });
    });
    return () => disconnectLive();
  }, [user?._id, qc]); // eslint-disable-line react-hooks/exhaustive-deps
}
