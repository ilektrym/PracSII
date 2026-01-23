from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, JSONResponse
from PIL import Image, ImageFilter, ImageEnhance
import io
from processing import image_YOLO
import numpy as np
import cv2

app = FastAPI(title="Image Processor API")

# Настройка CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["count_sheep"]
)

def process_image(image_bytes: bytes) -> tuple[bytes, dict]:
    """
    Обрабатывает изображение и возвращает байты + информацию
    """
    try:
        # Открываем изображение с помощью PIL
        try:
            original_image = Image.open(io.BytesIO(image_bytes))
            # Пытаемся определить формат
            image_format = original_image.format
        except UnidentifiedImageError:
            raise HTTPException(status_code=400, detail="Некорректный формат изображения")
        
        # Сохраняем оригинальную информацию
        original_info = {
            "format": image_format if image_format else "Unknown",
            "mode": original_image.mode,
            "width": original_image.width,
            "height": original_image.height,
            "size": len(image_bytes)
        }
        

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
    return {"message": "Image Processor API is running"}

@app.get("/api/health")
async def health_check():
    return {"status": "healthy"}

@app.post("/api/process")
async def process_image_endpoint(file: UploadFile = File(...)):
    """
    Обрабатывает загруженное изображение
    """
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

        # Возвращаем результат
        return Response(
            content=processed_bytes,
            media_type="image/jpeg",
            headers={
                "count_sheep": str(processed_info["count_sheep"]),
            }
        )
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка сервера: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)