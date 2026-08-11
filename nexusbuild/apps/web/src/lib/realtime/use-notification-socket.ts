"use client";

import { useEffect } from "react";
import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

/** One shared connection per tab. Authenticates via the httpOnly nb_at cookie — never a token in JS. */
function getSocket(): Socket {
  if (!socket) {
    const url = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    socket = io(url, { withCredentials: true, transports: ["websocket", "polling"] });
  }
  return socket;
}

export function useNotificationSocket(onNotification: (payload: unknown) => void) {
  useEffect(() => {
    const s = getSocket();
    s.on("notification.new", onNotification);
    return () => {
      s.off("notification.new", onNotification);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
