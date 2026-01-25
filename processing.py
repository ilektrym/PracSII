import shutil
import cv2
import supervision as sv
from ultralytics import YOLO
import os
import subprocess

BOX_COLOR = (0, 255, 0)
MODEL = YOLO("models/yolo11s_sheep.pt")

def image_YOLO(image):
    results = MODEL(image, verbose=False)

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

def strim_YOLO(cap):
    tracker = sv.ByteTrack(lost_track_buffer=50)  
    unique_ids = set()
    
    output_path = "output_video.mp4"
    # Параметры для пакетного сохранения
    FRAMES_DIR = "processed_frames"  # Папка для сохранения кадров
    os.makedirs(FRAMES_DIR, exist_ok=True) 

    fps = int(cap.get(cv2.CAP_PROP_FPS))

    BOX_COLOR = (0, 255, 0)  
    frame_count = 0

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        
        frame_count += 1
        frame_copy = frame.copy()  
        
        # Детекция
        results = MODEL(frame, verbose=False, device='cuda', conf=0.2)[0]
        
        # Конвертация в формат supervision
        detections = sv.Detections.from_ultralytics(results)
        
        # Трекинг 
        detections = tracker.update_with_detections(detections)
        
        # Сбор ID
        if detections.tracker_id is not None:
            for tracker_id in detections.tracker_id:
                if tracker_id is not None:
                    unique_ids.add(int(tracker_id))
        
        # Отрисовка боксов и ID
        if detections.tracker_id is not None:
            for i in range(len(detections.xyxy)):
                if detections.tracker_id[i] is not None:
                    xyxy = detections.xyxy[i]
                    x1, y1, x2, y2 = map(int, xyxy)
                    
                    # Рисуем bounding box
                    cv2.rectangle(frame_copy, (x1, y1), (x2, y2), BOX_COLOR, 2)
                    
                    # Добавляем ID
                    tracker_id = int(detections.tracker_id[i])
                    cv2.putText(frame_copy, f"ID: {tracker_id}", (x1, y1-10),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, BOX_COLOR, 2)
        
        # Добавляем счетчик уникальных овец
        cv2.putText(frame_copy, f"Unique sheep: {len(unique_ids)}", (10, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 0), 2)
        
        # Сохраняем кадр как изображение с ведущими нулями
        frame_filename = os.path.join(FRAMES_DIR, f"frame_{frame_count:06d}.jpg")
        cv2.imwrite(frame_filename, frame_copy)

    cap.release()

    if frame_count > 0:
        # Проверяем количество сохраненных кадров
        saved_frames = len([f for f in os.listdir(FRAMES_DIR) if f.endswith(('.jpg', '.png'))])

        if saved_frames != 0:
            try:
                
                # Определяем расширение файлов
                ext = '.jpg' if any(f.endswith('.jpg') for f in os.listdir(FRAMES_DIR)) else '.png'
                
                ffmpeg_cmd = [
                    'ffmpeg',
                    '-y',  
                    '-framerate', str(fps),  # FPS
                    '-i', os.path.join(FRAMES_DIR, f'frame_%06d{ext}'),  # Входные файлы
                    '-c:v', 'libx264',  # Кодек H.264
                    '-pix_fmt', 'yuv420p',  # Формат пикселей для совместимости
                    '-crf', '18',  # Качество 
                    '-preset', 'medium',  # Скорость кодирования
                    output_path
                ]
                
                # Запускаем FFmpeg
                subprocess.run(ffmpeg_cmd, capture_output=True, text=True)
                
                if os.path.exists(FRAMES_DIR):
                    shutil.rmtree(FRAMES_DIR)
            except FileNotFoundError:
                print("FFmpeg не найден. Установите FFmpeg или используйте альтернативный метод.")

    return output_path, len(unique_ids), frame_count