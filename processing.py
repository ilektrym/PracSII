from ultralytics import YOLO
import cv2


def image_YOLO(image):
    model = YOLO("models/yolo11s_sheep.pt")
    BOX_COLOR = (0, 255, 0)

    results = model(image, verbose=False)

    if len(results[0].boxes) > 0:
        # Получаем bounding boxes
        boxes = results[0].boxes.xyxy.cpu().numpy()  

        # Перебираем все обнаруженные объекты
        for box in boxes:
            x1, y1, x2, y2 = map(int, box)
            cv2.rectangle(image, (x1, y1), (x2, y2), BOX_COLOR, 2)
            
        return image, str(len(boxes))
    else:
        return None