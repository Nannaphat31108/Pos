"""อ่าน QR จากรูป (OpenCV) แล้วตรวจ CRC16-CCITT-FALSE ของ payload PromptPay แบบอิสระจากโค้ด JS"""
import sys
import cv2

img = cv2.imread(sys.argv[1])
img = cv2.copyMakeBorder(img, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
data, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
if not data:
    sys.exit('decode failed')

def crc16(s: str) -> str:
    crc = 0xFFFF
    for b in s.encode():
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return f'{crc:04X}'

if not data.endswith(crc16(data[:-4])):
    sys.exit('CRC mismatch: ' + data)
print(data)
