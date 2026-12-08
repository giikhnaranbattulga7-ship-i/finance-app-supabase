import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '../lib/supabase';
import { currentUserId, unwrap } from './helpers';

const BUCKET = 'receipts';
const MAX_WIDTH = 1280; // баримт уншигдахад хангалттай, файл жижиг

// Камер эсвэл цомгоос зураг сонгоод шахна. Цуцалбал null.
export async function pickReceipt(source: 'camera' | 'library'): Promise<string | null> {
  const permission = source === 'camera'
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error(source === 'camera' ? 'Камерын зөвшөөрөл өгөөгүй байна' : 'Зургийн цомгийн зөвшөөрөл өгөөгүй байна');

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result = source === 'camera'
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;

  return compress(result.assets[0]);
}

// Илгээхээс өмнө 1280px хүртэл багасгаж, JPEG 60% болгож шахна
async function compress(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  return saved.uri;
}

// Зургийг <user_id>/<transaction_id>.jpg замд хадгалаад гүйлгээнд холбоно
export async function uploadReceipt(transactionId: string, localUri: string): Promise<string> {
  const userId = await currentUserId();
  const path = `${userId}/${transactionId}.jpg`;
  const body = await (await fetch(localUri)).arrayBuffer();
  unwrap(await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: true }));
  unwrap(await supabase.from('transactions').update({ receipt_path: path }).eq('id', transactionId).select('id').single());
  return path;
}

export async function removeReceipt(transactionId: string, path: string) {
  unwrap(await supabase.storage.from(BUCKET).remove([path]));
  unwrap(await supabase.from('transactions').update({ receipt_path: null }).eq('id', transactionId).select('id').single());
}

// Хаалттай bucket тул 1 цагийн хугацаатай холбоос үүсгэнэ
export async function receiptUrl(path: string): Promise<string> {
  const { signedUrl } = unwrap(await supabase.storage.from(BUCKET).createSignedUrl(path, 3600));
  return signedUrl;
}
