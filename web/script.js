// Конфигурация
const API_URL = 'http://localhost:8000';

// Состояние приложения
const state = {
    activeTab: 'image',
    isProcessing: false,
    sheepCount: 0,
    videoStats: {
        maxSheepCount: 0,
        avgSheepCount: 0,
        totalFrames: 0
    },
    currentVideo: null,
    currentImage: null,
    statsData: [],
    statsFilter: {
        type: 'all',
        limit: 25
    }
};

// Элементы DOM
const tabButtons = document.querySelectorAll('.tab-btn');
const imageTab = document.getElementById('imageTab');
const videoTab = document.getElementById('videoTab');

const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const loading = document.getElementById('loading');
const resultsSection = document.getElementById('resultsSection');
const processedPreview = document.getElementById('processedPreview');
const sheepCountElement = document.getElementById('sheepCount');

const videoUploadArea = document.getElementById('videoUploadArea');
const videoFileInput = document.getElementById('videoFileInput');
const videoLoading = document.getElementById('videoLoading');
const videoResultsSection = document.getElementById('videoResultsSection');
const videoPreview = document.getElementById('videoPreview');
const videoSheepCountElement = document.getElementById('videoSheepCount');
const maxSheepCountElement = document.getElementById('maxSheepCount');
const avgSheepCountElement = document.getElementById('avgSheepCount');

const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stopBtn = document.getElementById('stopBtn');

const statsTab = document.getElementById('statsTab');
const statsLoading = document.getElementById('statsLoading');
const statsSummary = document.getElementById('statsSummary');
const statsEmpty = document.getElementById('statsEmpty');
const refreshStatsBtn = document.getElementById('refreshStatsBtn');

const resultBox = document.getElementById('resultBox');

// Инициализация
async function init() {
    await checkBackendHealth();
    setupEventListeners();
    setupVideoControls();
    setupStatsFilters();
}

// Проверка доступности бэкенда
async function checkBackendHealth() {
    try {
        const response = await fetch(`${API_URL}/api/health`);
        if (response.ok) {
            const data = await response.json();
            console.log('Backend is healthy, model loaded:', data.model_loaded);
            if (!data.model_loaded) {
                showError('Модель YOLO не загружена на сервере');
            }
        }
    } catch (error) {
        showError('Бэкенд недоступен. Запустите сервер на порту 8000.');
    }
}

// Переключение вкладок
function setupTabs() {
    tabButtons.forEach(button => {
        button.addEventListener('click', () => {
            const tabId = button.dataset.tab;
            
            // Обновляем активную кнопку
            tabButtons.forEach(btn => btn.classList.remove('active'));
            button.classList.add('active');
            
            // Обновляем активную вкладку
            state.activeTab = tabId;
            
            // Показываем активную вкладку
            document.querySelectorAll('.tab-content').forEach(content => {
                content.classList.remove('active');
            });
            
            document.getElementById(`${tabId}Tab`).classList.add('active');
            
            // Если выбрана вкладка статистики, загружаем данные
            if (tabId === 'stats') {
                loadStatistics();
            } else {
                // Скрываем результаты для других вкладок
                resetResults();
            }
        });
    });
}

// Сброс результатов
function resetResults() {
    if (state.activeTab === 'image') {
        resultsSection.classList.remove('show');
        processedPreview.innerHTML = '<div class="no-content">Обработанное изображение появится здесь</div>';
        sheepCountElement.textContent = '0';
        state.sheepCount = 0;
        
        // Очищаем предыдущее изображение
        if (state.currentImage) {
            URL.revokeObjectURL(state.currentImage);
            state.currentImage = null;
        }
    } else {
        videoResultsSection.classList.remove('show');
        videoPreview.innerHTML = '<div class="no-content">Обработанное видео появится здесь</div>';
        videoSheepCountElement.textContent = '0';
        maxSheepCountElement.textContent = '0';
        avgSheepCountElement.textContent = '0';
        
        // Очищаем предыдущее видео
        if (state.currentVideo) {
            if (state.currentVideo.src) {
                URL.revokeObjectURL(state.currentVideo.src);
            }
            state.currentVideo = null;
        }
        
        state.videoStats = {
            maxSheepCount: 0,
            avgSheepCount: 0,
            totalFrames: 0
        };
    }
}

// Показать сообщение об ошибке
function showError(message) {
    resultBox.className = 'result-box error show';
    resultBox.innerHTML = `<h3>Ошибка!</h3><p>${message}</p>`;
    setTimeout(() => resultBox.classList.remove('show'), 5000);
}

// Показать успешное сообщение
function showSuccess(message) {
    resultBox.className = 'result-box success show';
    resultBox.innerHTML = `<h3>Успешно!</h3><p>${message}</p>`;
    setTimeout(() => resultBox.classList.remove('show'), 3000);
}

// Обработка выбора изображения
function handleImageSelect(file) {
    if (!file) return;
    
    if (!file.type.startsWith('image/')) {
        showError('Пожалуйста, выберите файл изображения');
        return;
    }
    
    // Скрываем предыдущие результаты
    resultsSection.classList.remove('show');
    
    // Обрабатываем изображение
    processImage(file);
}

// Обработка выбора видео
function handleVideoSelect(file) {
    if (!file) return;
    
    if (!file.type.startsWith('video/')) {
        showError('Пожалуйста, выберите видео файл');
        return;
    }
    
    // Проверяем размер файла (ограничение 100MB)
    if (file.size > 100 * 1024 * 1024) {
        showError('Размер видео не должен превышать 100MB');
        return;
    }
    
    // Скрываем предыдущие результаты
    videoResultsSection.classList.remove('show');
    
    // Обрабатываем видео
    processVideoDownload(file);
}

// Обработка изображения
async function processImage(file) {
    if (state.isProcessing) return;
    
    state.isProcessing = true;
    loading.classList.add('show');
    
    try {
        const formData = new FormData();
        formData.append('file', file);
        
        const response = await fetch(`${API_URL}/api/process`, {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            const blob = await response.blob();
            const count = response.headers.get('count_sheep') || '0';
            const processingTime = response.headers.get('processing_time') || '0';
            
            // Отображаем результат
            displayImageResult(blob, count, processingTime);
            showSuccess(`Изображение обработано за ${processingTime} сек.`);
            
        } else {
            const error = await response.json();
            showError(error.detail || 'Ошибка при обработке изображения');
        }
    } catch (error) {
        showError('Ошибка сети. Проверьте подключение к серверу.');
        console.error('Processing error:', error);
    } finally {
        loading.classList.remove('show');
        state.isProcessing = false;
    }
}

// Cкачивание файла видео
async function processVideoDownload(file) {
    if (state.isProcessing) return;
    
    state.isProcessing = true;
    videoLoading.classList.add('show');
    
    try {
        const formData = new FormData();
        formData.append('file', file);
        
        // Используем эндпоинт для скачивания файла
        const response = await fetch(`${API_URL}/api/process-video`, {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            const blob = await response.blob();
            
            // Получаем статистику из заголовков
            const maxSheepCount = response.headers.get('max_sheep_count') || '0';
            const totalFrames = response.headers.get('total_frames') || '0';
            const processingTime = response.headers.get('processing_time') || '0';
            
            // Сохраняем статистику
            state.videoStats = {
                maxSheepCount: parseInt(maxSheepCount),
                totalFrames: parseInt(totalFrames)
            };
            
            // Создаем URL для видео
            const videoUrl = URL.createObjectURL(blob);
            
            // Отображаем результат
            displayVideoResult(videoUrl);
            showSuccess(`Видео обработано за ${processingTime} сек.`);
            
        } else {
            const error = await response.json();
            showError(error.detail || 'Ошибка при обработке видео');
        }
    } catch (error) {
        showError('Ошибка сети. Проверьте подключение к серверу.');
        console.error('Video processing error:', error);
    } finally {
        videoLoading.classList.remove('show');
        state.isProcessing = false;
    }
}

// Отображение результата изображения
function displayImageResult(blob, count, processingTime) {
    resultsSection.classList.add('show');
    
    // Создаем URL для изображения
    const imageUrl = URL.createObjectURL(blob);
    
    // Очищаем предыдущее изображение
    if (state.currentImage) {
        URL.revokeObjectURL(state.currentImage);
    }
    
    // Отображаем обработанное изображение
    processedPreview.innerHTML = `<img src="${imageUrl}" alt="Обработанное изображение">`;
    
    // Сохраняем ссылку на изображение
    state.currentImage = imageUrl;
    
    // Отображаем количество овец
    state.sheepCount = parseInt(count) || 0;
    sheepCountElement.textContent = state.sheepCount;
}

// Отображение результата видео 
function displayVideoResult(videoUrl) {
    videoResultsSection.classList.add('show');
    
    // Очищаем предыдущее видео если есть
    if (state.currentVideo) {
        if (state.currentVideo.src) {
            URL.revokeObjectURL(state.currentVideo.src);
        }
        state.currentVideo = null;
    }
    
    // Создаем элемент видео
    const videoElement = document.createElement('video');
    videoElement.src = videoUrl;
    videoElement.controls = true;
    videoElement.autoplay = true;
    videoElement.muted = true; 
    videoElement.style.width = '100%';
    videoElement.style.maxHeight = '500px';
    videoElement.style.borderRadius = '8px';
    videoElement.style.backgroundColor = '#000';
    
    // Обработчики событий видео
    videoElement.addEventListener('loadeddata', () => {
        console.log('Видео загружено, продолжительность:', videoElement.duration);
    });
    
    videoElement.addEventListener('error', (e) => {
        console.error('Ошибка загрузки видео:', e);
        showError('Ошибка воспроизведения видео. Проверьте формат файла.');
    });
    
    videoElement.addEventListener('canplay', () => {
        console.log('Видео готово к воспроизведению');
        // Автоматически запускаем воспроизведение
        videoElement.play().catch(e => {
            console.log('Автовоспроизведение заблокировано:', e);
            // Показываем кнопку play
            videoPreview.innerHTML += `
                <div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);">
                    <button id="manualPlayBtn" style="padding: 15px 30px; font-size: 18px; background: #667eea; color: white; border: none; border-radius: 8px; cursor: pointer;">
                        ▶️ Воспроизвести видео
                    </button>
                </div>
            `;
            
            document.getElementById('manualPlayBtn').addEventListener('click', () => {
                videoElement.play();
                document.getElementById('manualPlayBtn').style.display = 'none';
            });
        });
    });
    
    // Очищаем контейнер и добавляем видео
    videoPreview.innerHTML = '';
    videoPreview.style.position = 'relative';
    videoPreview.appendChild(videoElement);
    
    // Сохраняем ссылку на видео
    state.currentVideo = videoElement;
    
    // Обновляем статистику
    updateVideoStats();
}

// Обновление статистики видео
function updateVideoStats() {
    videoSheepCountElement.textContent = state.videoStats.maxSheepCount;
    maxSheepCountElement.textContent = state.videoStats.maxSheepCount;
    avgSheepCountElement.textContent = state.videoStats.avgSheepCount.toFixed(1);
}

// Настройка управления видео
function setupVideoControls() {
    playBtn.addEventListener('click', () => {
        if (state.currentVideo) {
            if (typeof state.currentVideo.play === 'function') {
                state.currentVideo.play();
            }
        }
    });
    
    pauseBtn.addEventListener('click', () => {
        if (state.currentVideo) {
            if (typeof state.currentVideo.pause === 'function') {
                state.currentVideo.pause();
            }
        }
    });
    
    stopBtn.addEventListener('click', () => {
        if (state.currentVideo) {
            if (typeof state.currentVideo.pause === 'function') {
                state.currentVideo.pause();
            }
            if (state.currentVideo.currentTime !== undefined) {
                state.currentVideo.currentTime = 0;
            }
        }
    });
}

async function loadStatistics() {
    try {
        // Показываем индикатор загрузки
        statsLoading.classList.add('show');
        statsEmpty.style.display = 'none';
        statsSummary.style.display = 'none';
        
        // Загружаем статистику с бэкенда
        const response = await fetch(`${API_URL}/api/statistics`);
        
        if (response.ok) {
            const statsData = await response.json();
            renderStatistics(statsData);
        } else {
            showError('Не удалось загрузить статистику');
            statsEmpty.style.display = 'block';
        }
    } catch (error) {
        console.error('Ошибка загрузки статистики:', error);
        showError('Ошибка сети при загрузке статистики');
        statsEmpty.style.display = 'block';
    } finally {
        statsLoading.classList.remove('show');
    }
}

// Функция рендеринга статистики
function renderStatistics(statsData) {
    // Обновляем сводную информацию
    document.getElementById('totalRequests').textContent = statsData.total_requests || 0;
    document.getElementById('imageRequests').textContent = statsData.image_requests || 0;
    document.getElementById('videoRequests').textContent = statsData.video_requests || 0;
    document.getElementById('totalSheep').textContent = statsData.total_sheep_count || 0;
    document.getElementById('avgTime').textContent = `${statsData.avg_processing_time || 0}с`;
    document.getElementById('totalSize').textContent = statsData.total_file_size_formatted || '0 Bytes';
    document.getElementById('lastUpdateTime').textContent = new Date(statsData.generated_at || new Date()).toLocaleString('ru-RU');
    
    // Показываем сводную информацию
    statsSummary.style.display = 'grid';
    
    // Обрабатываем последнюю активность
    const recentActivityBody = document.getElementById('recentActivityBody');
    recentActivityBody.innerHTML = '';
    
    if (statsData.recent_activity && statsData.recent_activity.length > 0) {
        statsData.recent_activity.forEach(activity => {
            const row = document.createElement('tr');
            
            const time = new Date(activity.timestamp).toLocaleTimeString('ru-RU');
            const typeText = activity.type === 'image_processing' ? 'Изображение' : 'Видео';
            const typeClass = activity.type === 'image_processing' ? 'type-image' : 'type-video';
            const filename = activity.filename || 'Без имени';
            const shortFilename = filename.length > 20 ? filename.substring(0, 20) + '...' : filename;
            const sheepCount = activity.sheep_count || 0;
            const processingTime = `${parseFloat(activity.processing_time || 0).toFixed(2)}с`;
            
            row.innerHTML = `
                <td class="time-info">${time}</td>
                <td><span class="type-badge ${typeClass}">${typeText}</span></td>
                <td class="file-info" title="${filename}">${shortFilename}</td>
                <td class="sheep-count">${sheepCount}</td>
                <td class="time-info">${processingTime}</td>
            `;
            
            recentActivityBody.appendChild(row);
        });
    } else {
        recentActivityBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #999;">Нет данных</td></tr>';
    }
    
    // Обрабатываем статистику по дням
    const dailyStatsBody = document.getElementById('dailyStatsBody');
    dailyStatsBody.innerHTML = '';
    
    if (statsData.daily_statistics && statsData.daily_statistics.length > 0) {
        statsData.daily_statistics.forEach(day => {
            const row = document.createElement('tr');
            
            // Форматируем дату
            const date = new Date(day.date);
            const formattedDate = date.toLocaleDateString('ru-RU', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            });
            
            row.innerHTML = `
                <td>${formattedDate}</td>
                <td>${day.total_requests || 0}</td>
                <td>${day.images || 0}</td>
                <td>${day.videos || 0}</td>
                <td class="sheep-count">${day.total_sheep || 0}</td>
            `;
            
            dailyStatsBody.appendChild(row);
        });
    } else {
        dailyStatsBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #999;">Нет данных</td></tr>';
    }
    
    // Скрываем сообщение о пустой статистике
    statsEmpty.style.display = 'none';
}

// Обновление сводной информации
function updateStatsSummary(filteredData) {
    const totalRecords = state.statsData.length;
    const imageRecords = state.statsData.filter(item => item.type === 'image_processing').length;
    const videoRecords = state.statsData.filter(item => item.type === 'video_processing').length;
    
    // Определяем время последнего обновления
    let lastUpdate = '-';
    if (state.statsData.length > 0) {
        const lastRecord = state.statsData[state.statsData.length - 1];
        lastUpdate = new Date(lastRecord.timestamp).toLocaleTimeString('ru-RU');
    }
    
    totalRecordsElement.textContent = totalRecords;
    imageRecordsElement.textContent = imageRecords;
    videoRecordsElement.textContent = videoRecords;
    lastUpdateElement.textContent = lastUpdate;
}

// Настройка фильтров статистики
function setupStatsFilters() {
    refreshStatsBtn.addEventListener('click', () => {
        loadStatistics();
    });
}

// Общая функция для настройки drag and drop
function setupDragAndDrop(dropArea, inputElement, handler) {
    dropArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropArea.classList.add('dragover');
    });
    
    dropArea.addEventListener('dragleave', () => {
        dropArea.classList.remove('dragover');
    });
    
    dropArea.addEventListener('drop', (e) => {
        e.preventDefault();
        dropArea.classList.remove('dragover');
        
        if (e.dataTransfer.files.length) {
            const file = e.dataTransfer.files[0];
            handler(file);
        }
    });
    
    inputElement.addEventListener('change', (e) => {
        if (e.target.files.length) {
            handler(e.target.files[0]);
            e.target.value = '';
        }
    });
}

// Настройка обработчиков событий
function setupEventListeners() {
    // Настройка вкладок
    setupTabs();
    
    // Обработка изображений
    setupDragAndDrop(uploadArea, fileInput, handleImageSelect);
    
    // Обработка видео
    setupDragAndDrop(videoUploadArea, videoFileInput, handleVideoSelect);
}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', init);