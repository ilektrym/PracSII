from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, JSONResponse, StreamingResponse
from PIL import Image, ImageFilter, ImageEnhance
import io
import json
import os
from datetime import datetime
import numpy as np
import cv2
from PIL import UnidentifiedImageError
from ultralytics import YOLO
import supervision as sv
import uuid
from typing import List, Dict, Any
import time
from processing import image_YOLO, strim_YOLO  
import asyncio

app = FastAPI(title="Sheep Counter API")

# Настройка CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["count_sheep", "max_sheep_count", "avg_sheep_count", "total_frames", "processing_time"]
)

# Конфигурация
MODEL_PATH = "models/yolo11s_sheep.pt"
HISTORY_FILE = "history.json"
BOX_COLOR = (0, 255, 0)  
video_stats = {}

# Загрузка модели YOLO
try:
    model = YOLO(MODEL_PATH)
    print(f"Модель {MODEL_PATH} успешно загружена")
except Exception as e:
    print(f"Ошибка загрузки модели: {e}")
    model = None

# Инициализация трекера
tracker = sv.ByteTrack(lost_track_buffer=50)

def save_to_history(request_type: str, data: Dict[str, Any]):
    """Сохраняет запрос в историю"""
    try:
        # Создаем запись
        history_entry = {
            "id": str(uuid.uuid4()),
            "timestamp": datetime.now().isoformat(),
            "type": request_type,
            "data": data
        }
        
        # Загружаем существующую историю
        history = []
        if os.path.exists(HISTORY_FILE):
            try:
                with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
                    history = json.load(f)
            except json.JSONDecodeError:
                history = []
        
        # Добавляем новую запись (ограничиваем историю последними 1000 записей)
        history.append(history_entry)
        history = history[-1000:]
        
        # Сохраняем историю
        with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
            json.dump(history, f, ensure_ascii=False, indent=2)
            
        print(f"Запись сохранена в историю: {request_type}")
        
    except Exception as e:
        print(f"Ошибка сохранения истории: {e}")

def format_file_size(bytes):
    """Форматирует размер файла в читаемый вид"""
    if bytes == 0:
        return "0 Bytes"
    units = ['Bytes', 'KB', 'MB', 'GB']
    i = 0
    while bytes >= 1024 and i < len(units) - 1:
        bytes /= 1024
        i += 1
    return f"{bytes:.2f} {units[i]}"

def process_image(image_bytes: bytes) -> tuple[bytes, dict]:
    """
    Обрабатывает изображение и возвращает байты + информацию
    """
    try:
        # Открываем изображение с помощью PIL
        try:
            original_image = Image.open(io.BytesIO(image_bytes))
        except UnidentifiedImageError:
            raise HTTPException(status_code=400, detail="Некорректный формат изображения")
        
        # Конвертируем в формат OpenCV
        rgb_image = original_image.convert('RGB')
        image_np = np.array(rgb_image)
        image_cv = cv2.cvtColor(image_np, cv2.COLOR_RGB2BGR)

        # Применяем YOLO обработку
        processed_cv_image, count = image_YOLO(image_cv)  
        processed_rgb = cv2.cvtColor(processed_cv_image, cv2.COLOR_BGR2RGB)
        processed_image = Image.fromarray(processed_rgb)

        # Сохраняем в байты
        output_buffer = io.BytesIO()
        processed_image.save(output_buffer, format='JPEG', quality=90)
        processed_bytes = output_buffer.getvalue()

        processed_info = {
            "count_sheep": count
        }
        
        return processed_bytes, processed_info
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка обработки изображения: {str(e)}")

@app.get("/")
async def root():
    return {"message": "Sheep Counter API is running"}

@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "model_loaded": model is not None}

@app.get("/api/history")
async def get_history(limit: int = 100):
    """Возвращает историю запросов"""
    try:
        if os.path.exists(HISTORY_FILE):
            with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
                history = json.load(f)
            return history[-limit:]
        return []
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка чтения истории: {str(e)}")

@app.get("/api/statistics")
async def get_statistics():
    """Возвращает статистику обработки файлов"""
    try:
        if not os.path.exists(HISTORY_FILE):
            return {
                "total_requests": 0,
                "image_requests": 0,
                "video_requests": 0,
                "total_sheep_count": 0,
                "avg_processing_time": 0,
                "recent_activity": []
            }
        
        with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
            history = json.load(f)
        
        # Основная статистика
        total_requests = len(history)
        image_requests = sum(1 for item in history if item["type"] == "image_processing")
        video_requests = sum(1 for item in history if item["type"] == "video_processing")
        
        # Подсчет общего количества овец
        total_sheep_count = 0
        total_processing_time = 0
        valid_requests = 0
        
        for item in history:
            data = item.get("data", {})
            if item["type"] == "image_processing":
                sheep_count = data.get("count_sheep", 0)
                if isinstance(sheep_count, (int, float)):
                    total_sheep_count += int(sheep_count)
            elif item["type"] == "video_processing":
                sheep_count = data.get("max_sheep_count", 0)
                if isinstance(sheep_count, (int, float)):
                    total_sheep_count += int(sheep_count)
            
            # Суммируем время обработки
            processing_time = data.get("processing_time", 0)
            if isinstance(processing_time, (int, float)):
                total_processing_time += float(processing_time)
                valid_requests += 1
        
        # Среднее время обработки
        avg_processing_time = total_processing_time / max(valid_requests, 1)
        
        # Последние 10 записей для активности
        recent_activity = []
        for item in history[-10:]:
            recent_activity.append({
                "id": item.get("id", ""),
                "timestamp": item.get("timestamp", ""),
                "type": item.get("type", ""),
                "filename": item.get("data", {}).get("filename", ""),
                "sheep_count": item.get("data", {}).get("count_sheep", item.get("data", {}).get("max_sheep_count", 0)),
                "processing_time": item.get("data", {}).get("processing_time", 0)
            })
        
        # Статистика по дням
        daily_stats = {}
        for item in history:
            timestamp = item.get("timestamp", "")
            if timestamp:
                date = timestamp.split("T")[0]  # Получаем дату YYYY-MM-DD
                if date not in daily_stats:
                    daily_stats[date] = {"images": 0, "videos": 0, "total_sheep": 0}
                
                if item["type"] == "image_processing":
                    daily_stats[date]["images"] += 1
                    daily_stats[date]["total_sheep"] += int(item.get("data", {}).get("count_sheep", 0))
                elif item["type"] == "video_processing":
                    daily_stats[date]["videos"] += 1
                    daily_stats[date]["total_sheep"] += int(item.get("data", {}).get("max_sheep_count", 0))
        
        # Форматируем статистику по дням
        formatted_daily_stats = [
            {
                "date": date,
                "images": stats["images"],
                "videos": stats["videos"],
                "total_sheep": stats["total_sheep"],
                "total_requests": stats["images"] + stats["videos"]
            }
            for date, stats in sorted(daily_stats.items(), reverse=True)[:30]  # Последние 30 дней
        ]
        
        # Размер файлов
        total_file_size = sum(item.get("data", {}).get("file_size", 0) for item in history)
        
        return {
            "total_requests": total_requests,
            "image_requests": image_requests,
            "video_requests": video_requests,
            "total_sheep_count": total_sheep_count,
            "avg_processing_time": round(avg_processing_time, 2),
            "total_file_size": total_file_size,
            "total_file_size_formatted": format_file_size(total_file_size),
            "daily_statistics": formatted_daily_stats,
            "recent_activity": recent_activity,
            "generated_at": datetime.now().isoformat()
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка получения статистики: {str(e)}")

@app.post("/api/process")
async def process_image_endpoint(file: UploadFile = File(...)):
    """
    Обрабатывает загруженное изображение
    """
    start_time = time.time()
    
    try:
        # Проверяем тип файла
        if not file.content_type.startswith('image/'):
            raise HTTPException(
                status_code=400, 
                detail="Файл должен быть изображением"
            )
        
        # Читаем файл
        contents = await file.read()
        
        # Проверяем валидность изображения
        try:
            Image.open(io.BytesIO(contents)).verify()
        except Exception:
            raise HTTPException(status_code=400, detail="Неверный формат изображения")
        
        # Обрабатываем изображение
        processed_bytes, processed_info = process_image(contents)

        # Сохраняем в историю
        history_data = {
            "filename": file.filename,
            "content_type": file.content_type,
            "file_size": len(contents),
            "count_sheep": processed_info["count_sheep"],
            "processing_time": round(time.time() - start_time, 2)
        }
        save_to_history("image_processing", history_data)

        # Возвращаем результат
        return Response(
            content=processed_bytes,
            media_type="image/jpeg",
            headers={
                "count_sheep": str(processed_info["count_sheep"]),
                "processing_time": str(round(time.time() - start_time, 2))
            }
        )
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка сервера: {str(e)}")


@app.post("/api/process-video")
async def process_video_endpoint(file: UploadFile = File(...)):
    """
    Обрабатывает видео и возвращает обработанное видео файлом
    """
    start_time = time.time()
    
    try:
        # Проверяем тип файла
        if not file.content_type.startswith('video/'):
            raise HTTPException(
                status_code=400, 
                detail="Файл должен быть видео"
            )
        
        # Читаем файл
        contents = await file.read()
        
        # Создаем временный файл для видео
        temp_video_path = f"temp_video_{uuid.uuid4()}.mp4"
        with open(temp_video_path, 'wb') as f:
            f.write(contents)
        
        # Открываем видео
        cap = cv2.VideoCapture(temp_video_path)
        
        if not cap.isOpened():
            os.remove(temp_video_path)
            raise HTTPException(status_code=400, detail="Не удалось открыть видео файл")
        
        output_path, sheep_count, frame_count = strim_YOLO(cap)

        # Читаем обработанное видео
        with open(output_path, 'rb') as f:
            processed_video = f.read()
        
        # Удаляем временные файлы
        os.remove(temp_video_path)
        os.remove(output_path)
        
        # Сохраняем в историю
        history_data = {
            "filename": file.filename,
            "content_type": file.content_type,
            "file_size": len(contents),
            "total_frames": frame_count,
            "max_sheep_count": sheep_count,
            "processing_time": round(time.time() - start_time, 2)
        }
        save_to_history("video_processing", history_data)
        
        # Возвращаем результат
        return Response(
            content=processed_video,
            media_type="video/mp4",
            headers={
                "Content-Disposition": f"attachment; filename=processed_{file.filename}",
                "max_sheep_count": str(sheep_count),
                "total_frames": str(frame_count),
                "processing_time": str(round(time.time() - start_time, 2))
            }
        )
        
    except HTTPException:
        raise
    except Exception as e:
        # Удаляем временные файлы если они существуют
        if 'temp_video_path' in locals() and os.path.exists(temp_video_path):
            os.remove(temp_video_path)
        if 'output_path' in locals() and os.path.exists(output_path):
            os.remove(output_path)
            
        raise HTTPException(status_code=500, detail=f"Ошибка обработки видео: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)