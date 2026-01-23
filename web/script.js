// Конфигурация
const API_URL = 'http://localhost:8000';

// Состояние приложения
const state = {
    count_sheep: 0,
};

// Элементы DOM
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const browseBtn = document.getElementById('browseBtn');
const selectedFile = document.getElementById('selectedFile');
const fileInfoGrid = document.getElementById('fileInfoGrid');
const loading = document.getElementById('loading');
const resultsSection = document.getElementById('resultsSection');
const processedPreview = document.getElementById('processedPreview');
const processedInfoGrid = document.getElementById('processedInfoGrid');
const downloadBtn = document.getElementById('downloadBtn');
const resultBox = document.getElementById('resultBox');

// Инициализация
async function init() {
    await checkBackendHealth();
    setupEventListeners();
}

// Проверка доступности бэкенда
async function checkBackendHealth() {
    try {
        const response = await fetch(`${API_URL}/api/health`);
        if (response.ok) {
            console.log('Backend is healthy');
        }
    } catch (error) {
        showError('Бэкенд недоступен. Запустите сервер на порту 8000.');
    }
}

// Показать сообщение об ошибке
function showError(message) {
    resultBox.className = 'result-box error';
    resultBox.innerHTML = `<h3>Ошибка!</h3><p>${message}</p>`;
}

// Показать успешное сообщение
function showSuccess(message) {
    resultBox.className = 'result-box success';
    resultBox.innerHTML = `<h3>Успешно!</h3><p>${message}</p>`;
}

// Форматирование размера файла
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Обработка выбора файла
function handleFileSelect(file) {
    if (!file) return;
    
    // Проверяем тип файла
    if (!file.type.startsWith('image/')) {
        showError('Пожалуйста, выберите файл изображения');
        return;
    }
    
    state.currentFile = file;
    
    
    // Скрываем предыдущие результаты
    hideResults();
    
    // Автоматически запускаем обработку
    setTimeout(() => processImage(), 500);
}


// Скрыть результаты
function hideResults() {
    resultsSection.classList.remove('show');
    processedPreview.innerHTML = '<div class="no-image">Обработанное изображение появится здесь</div>';
    processedInfoGrid.innerHTML = '';
}

// Обработка изображения
async function processImage() {
    if (!state.currentFile) return;
    
    // Показываем индикатор загрузки
    loading.classList.add('show');
    selectedFile.classList.remove('show');
    
    try {
        // Создаем FormData
        const formData = new FormData();
        formData.append('file', state.currentFile);
        
        // Отправляем запрос на сервер
        const response = await fetch(`${API_URL}/api/process`, {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            // Получаем обработанное изображение
            const blob = await response.blob();
            
            // Создаем URL для отображения
            if (state.processedImageUrl) {
                URL.revokeObjectURL(state.processedImageUrl);
            }
            
            state.processedImageUrl = URL.createObjectURL(blob);
            
            // Сохраняем информацию из заголовков
            state.processedInfo = {
                count_sheep: response.headers.get('count_sheep')

            };
            
            // Отображаем результат
            displayResults(blob);

        } else {
            const error = await response.json();
            showError(error.detail || 'Ошибка при обработке изображения');
            selectedFile.classList.add('show');
        }
    } catch (error) {
        showError('Ошибка сети. Проверьте подключение к серверу.');
        console.error('Processing error:', error);
        selectedFile.classList.add('show');
    } finally {
        // Скрываем индикатор загрузки
        loading.classList.remove('show');
    }
}

// Отображение результатов
function displayResults(blob) {
    // Показываем секцию результатов
    resultsSection.classList.add('show');
    
    // Отображаем обработанное изображение
    processedPreview.innerHTML = `<img src="${state.processedImageUrl}" alt="Processed">`;

    // Отображаем информацию о результате
    processedInfoGrid.innerHTML = `
        <div class="info-item">
            <div class="info-label">Количество овец</div>
            <div class="info-value">${state.processedInfo.count_sheep}</div>
        </div>
    `;
    
}

// Скачивание обработанного изображения
function downloadProcessedImage(blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    
    // Генерируем имя файла
    const originalName = state.currentFile.name;
    const nameWithoutExt = originalName.substring(0, originalName.lastIndexOf('.'));
    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
    a.download = `processed_${nameWithoutExt}_${timestamp}.jpg`;
    
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    showSuccess('Изображение скачано!');
}

// Настройка обработчиков событий
function setupEventListeners() {
    // Выбор файла
    browseBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
        handleFileSelect(e.target.files[0]);
        fileInput.value = '';
    });
    
    // Drag and Drop
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    
    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });
    
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        
        if (e.dataTransfer.files.length) {
            handleFileSelect(e.dataTransfer.files[0]);
        }
    });
    
    // Клик по области загрузки
    uploadArea.addEventListener('click', () => {
        fileInput.click();
    });
}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', init);