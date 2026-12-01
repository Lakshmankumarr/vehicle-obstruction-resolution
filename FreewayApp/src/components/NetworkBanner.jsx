/**
 * FreeWay Community - Network Banner
 * Displays a banner when network connectivity is poor or offline
 */
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing } from 'react-native';
import { useNetwork } from '../context/NetworkContext';

export default function NetworkBanner({ onRetry, style }) {
  const { isOnline, isPoorConnection, isOffline } = useNetwork();

  // Animate banner slide-in/out
  const [isVisible, setIsVisible] = React.useState(false);
  const [bannerHeight] = React.useState(50);

  React.useEffect(() => {
    const shouldShow = !isOnline || isPoorConnection;
    setIsVisible(shouldShow);
  }, [isOnline, isPoorConnection]);

  if (!isVisible) {
    return null;
  }

  const getBannerContent = () => {
    if (isOffline) {
      return {
        text: 'You\'re offline. Some features may be unavailable.',
        actionText: 'Retry',
        bgColor: '#EF4444',
      };
    }
    return {
      text: 'Poor connection. Some features may be slow.',
      actionText: 'Retry',
      bgColor: '#F59E0B',
    };
  };

  const { text, actionText, bgColor } = getBannerContent();

  return (
    <Animated.View
      style={[
        styles.banner,
        { backgroundColor: bgColor },
        style,
      ]}
      entering={FadeIn}
      exiting={FadeOut}
    >
      <View style={styles.content}>
        <Text style={styles.text}>{text}</Text>
        {onRetry && (
          <TouchableOpacity
            onPress={onRetry}
            style={styles.retryButton}
            activeOpacity={0.8}
          >
            <Text style={styles.retryText}>{actionText}</Text>
          </TouchableOpacity>
        )}
      </View>
    </Animated.View>
  );
}

// Animation presets
const FadeIn = {
  opacity: { 0: 1 },
  translateY: { -50: 0 },
  duration: 300,
  easing: Easing.out(Easing.cubic),
};

const FadeOut = {
  opacity: { 1: 0 },
  translateY: { 0: -50 },
  duration: 200,
  easing: Easing.in(Easing.cubic),
};

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 50,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 1000,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  text: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  retryButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 16,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});

export default NetworkBanner;