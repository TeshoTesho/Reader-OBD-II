// Variáveis Globais
let device, characteristic;
let totalDistance = 0;
let lastTimestamp = Date.now();

// Estado dos Sensores
let state = {
    speed: 0,
    maf: 0,
    fuel: 0
};

// Elementos da Interface
const btnConnect = document.getElementById('btnConnect');
const statusText = document.getElementById('status');

// 1. Configuração de Comandos OBD2 (PIDs)
const PIDs = {
    SPEED: '010D\r',
    FUEL: '012F\r',
    MAF: '0110\r'
};

// 2. Processamento de Respostas Hexadecimais
function processOBDData(dataString) {
    // Remove espaços e limpa a string
    const cleanData = dataString.replace(/\s+/g, '');
    
    // Verifica se é uma resposta positiva (deve começar com 41)
    if (!cleanData.startsWith('41')) return;

    const pid = cleanData.substring(2, 4); // Pega o PID (ex: 0D)
    const A = parseInt(cleanData.substring(4, 6), 16);
    const B = parseInt(cleanData.substring(6, 8), 16);

    switch(pid) {
        case '0D': // Velocidade
            state.speed = A;
            updateElement('speed', state.speed);
            calculateTrip();
            break;
            
        case '2F': // Nível de Combustível
            state.fuel = (100 / 255) * A;
            updateElement('fuel', state.fuel.toFixed(1));
            break;

        case '10': // MAF (Fluxo de Ar)
            state.maf = ((A * 256) + B) / 100;
            calculateConsumption();
            break;
    }
}

// 3. Cálculos Matemáticos
function calculateTrip() {
    const now = Date.now();
    const dt = (now - lastTimestamp) / 1000 / 3600; // Segundos para Horas
    if (state.speed > 0) {
        totalDistance += state.speed * dt;
        updateElement('trip', totalDistance.toFixed(2));
    }
    lastTimestamp = now;
}

function calculateConsumption() {
    if (state.maf > 0 && state.speed > 0) {
        // Fórmula para Gasolina (Estimada)
        const litersPerHour = (state.maf * 3600) / (14.7 * 720);
        const kmPerLiter = state.speed / litersPerHour;
        updateElement('consumption', kmPerLiter.toFixed(1));
    }
}

function updateElement(id, value) {
    const el = document.getElementById(id);
    if (el) el.innerText = value;
}

// 4. Conexão Bluetooth
btnConnect.addEventListener('click', async () => {
    try {
        statusText.innerText = "Buscando dispositivo...";
        
        device = await navigator.bluetooth.requestDevice({
            filters: [{ services: ['0000fff0-0000-1000-8000-00805f9b34fb'] }],
            optionalServices: ['0000fff1-0000-1000-8000-00805f9b34fb']
        });

        const server = await device.gatt.connect();
        const service = await server.getPrimaryService('0000fff0-0000-1000-8000-00805f9b34fb');
        characteristic = await service.getCharacteristic('0000fff1-0000-1000-8000-00805f9b34fb');

        // Ativar notificações para receber respostas
        await characteristic.startNotifications();
        characteristic.addEventListener('characteristicvaluechanged', (event) => {
            const decoder = new TextDecoder();
            const message = decoder.decode(event.target.value).trim();
            processOBDData(message);
        });

        statusText.innerText = "Conectado!";
        statusText.className = "text-success mt-2";
        btnConnect.classList.replace('btn-primary', 'btn-success');

        // Iniciar Ciclo de Perguntas (Polling)
        startPolling();

    } catch (error) {
        console.error(error);
        statusText.innerText = "Erro: " + error.message;
    }
});

// 5. Loop de Requisições (Sequencial)
async function startPolling() {
    const commands = [PIDs.SPEED, PIDs.FUEL, PIDs.MAF];
    let i = 0;
    
    setInterval(async () => {
        if (!characteristic) return;
        try {
            const encoder = new TextEncoder();
            await characteristic.writeValue(encoder.encode(commands[i]));
            i = (i + 1) % commands.length; 
        } catch (e) {
            console.warn("Falha no envio do comando:", e);
        }
    }, 800); // Intervalo de 800ms para dar tempo do carro responder
}