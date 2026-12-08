import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// Push зөвхөн бодит утсан дээр (APK / TestFlight). Web болон эмулятор дээр алгасна.
const supported = Platform.OS !== 'web';
let currentToken: string | null = null;

if (supported) {
  // Апп нээлттэй үед ирсэн мэдэгдлийг мөн харуулна
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Нэвтэрсний дараа зөвшөөрөл асууж, Expo push токеноо Supabase-д бүртгэнэ
export async function registerPushToken(): Promise<void> {
  if (!supported || !Device.isDevice) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Z Money',
      importance: AndroidImportance.DEFAULT,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
  if (error) throw new Error(error.message);
  currentToken = token;
}

// Гарахаас өмнө энэ утасны токеныг устгана (өөр хүн нэвтэрвэл мэдэгдэл андуурч очихгүй)
export async function unregisterPushToken(): Promise<void> {
  if (!currentToken) return;
  await supabase.from('push_tokens').delete().eq('token', currentToken);
  currentToken = null;
}

// Мэдэгдэл дээр дарахад data.url-д заасан дэлгэц рүү очно
export function usePushNavigation() {
  useEffect(() => {
    if (!supported) return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    });
    return () => sub.remove();
  }, []);
}
