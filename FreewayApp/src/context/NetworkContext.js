/**
 * FreeWay Community - Network Context
 * Provides global network connectivity state across the app
 */
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import NetInfo from '@react-native-community/netinfo';

const NetworkContext = createContext(null);

export function NetworkProvider({ children }) {
  const [isConnected, setIsConnected] = useState(true);
  const [isInternetReachable, setIsInternetReachable] = useState(true);
  const [connectionType, setConnectionType] = useState('unknown');
  const [isPoorConnection, setIsPoorConnection] = useState(false);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const wasConnected = isConnected;
      const isNowConnected = state.isConnected === true;
      const isInternetReachableNow = state.isInternetReachable === true;
      const type = state.type || 'unknown';

      setIsConnected(isNowConnected);
      setIsInternetReachable(isInternetReachableNow);
      setConnectionType(type);
      setIsPoorConnection(!isInternetReachableNow || type === 'none');

      // Log connectivity changes for debugging
      if (wasConnected !== isNowConnected) {
        console.log(`Network connectivity changed: ${wasConnected} -> ${isNowConnected}, type: ${type}`);
      }
    });

    // Get initial state
    NetInfo.fetch().then((state) => {
      setIsConnected(state.isConnected === true);
      setIsInternetReachable(state.isInternetReachable === true);
      setConnectionType(state.type || 'unknown');
      setIsPoorConnection(!(state.isInternetReachable === true) || state.type === 'none');
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Function to manually trigger a connectivity check
  const checkConnectivity = useCallback(async () => {
    const state = await NetInfo.fetch();
    setIsConnected(state.isConnected === true);
    setIsInternetReachable(state.isInternetReachable === true);
    setConnectionType(state.type || 'unknown');
    setIsPoorConnection(!(state.isInternetReachable === true) || state.type === 'none');
    return state;
  }, []);

  const value = {
    isConnected,
    isInternetReachable,
    connectionType,
    isPoorConnection,
    checkConnectivity,
    // Convenience flags
    isOnline: isConnected && isInternetReachable,
    isOffline: !isConnected || !isInternetReachable,
  };

  return (
    <NetworkContext.Provider value={value}>
      {children}
    </NetworkContext.Provider>
  );
}

export function useNetwork() {
  const context = useContext(NetworkContext);
  if (!context) {
    throw new Error('useNetwork must be used within a NetworkProvider');
  }
  return context;
}

export default NetworkContext;