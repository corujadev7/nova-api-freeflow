import express from 'express'
import axios from 'axios'
import cors from 'cors'
import dotenv from 'dotenv';
import { gerarPix } from './pix.js'
import crypto from 'crypto'
import { initializeDatabase, getDb, getConfig, setConfig, getAllConfigs, incrementarEstatisticasDiarias } from './database.js';
dotenv.config()



const app = express()

const corsOptions = {
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
};

app.use(cors(corsOptions));
app.use(express.json())
// Inicializar banco
await initializeDatabase();

const searchPlate = async (plate) => {
    try {
        const response = await axios.get(`https://zpy-customer-communication-ecommerce-bff.usezapay.com.br/api/v1/vehicle/${plate}`, {
            headers: {
                "accept": "application/json, text/plain, */*",
                "accept-language": "en-US,en;q=0.9",
                "authorization": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJleHBpcmVfYXQiOjIwNzM2MDA2MjMuNDAwMDQzLCJ1c2VyX2lkIjoiNzUwNTU5OCIsImF1ZCI6IkpGVlBKdTBIQzNhM1JJeG9BMTVXYXRHeUpkSDk3QmdpIiwiaXNzIjoiaHR0cDpsb2NhbGhvc3Q6ODAwMC8iLCJpYXQiOjE3NzM2MDA2MjMuNDAwMDIyLCJqdGkiOiJOb25lIn0.9JXl1c9WRyYFydlKOFcG5ECC5M0Vu3Gzip96b73H2e8",
                "priority": "u=1, i",
                "sec-ch-ua": "\"Google Chrome\";v=\"143\", \"Chromium\";v=\"143\", \"Not A(Brand\";v=\"24\"",
                "sec-ch-ua-mobile": "?1",
                "sec-ch-ua-platform": "\"Android\"",
                "sec-fetch-dest": "empty",
                "sec-fetch-mode": "cors",
                "sec-fetch-site": "same-site",
                "test_refresh_token": "true",
                "User-Agent": "Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"
            },
            referrer: "https://app.usezapay.com.br/",
            timeout: 15000, // 15 segundos de timeout
            withCredentials: true
        });

        // console.log("API Response Status:", response.status);
        // console.log("Vehicle Data:", response.data);
        return response.data;

    } catch (error) {
        console.error("Error in searchPlate:");

        if (error.response) {
            // A requisição foi feita e o servidor respondeu com status diferente de 2xx
            console.error("Response Status:", error.response.status);
            console.error("Response Headers:", error.response.headers);
            console.error("Response Data (first 500 chars):",
                typeof error.response.data === 'string'
                    ? error.response.data.substring(0, 500)
                    : JSON.stringify(error.response.data).substring(0, 500));

            // Verifica se a resposta é HTML
            if (typeof error.response.data === 'string' && error.response.data.includes('<html')) {
                throw new Error("API returned HTML instead of JSON. The endpoint might be blocking requests from Vercel.");
            }

            throw new Error(`API Error: ${error.response.status} - ${JSON.stringify(error.response.data)}`);

        } else if (error.request) {
            // A requisição foi feita mas nenhuma resposta foi recebida
            console.error("No response received:", error.request);
            throw new Error("No response received from API. Check network connectivity.");

        } else {
            // Algo aconteceu na configuração da requisição
            console.error("Request setup error:", error.message);
            throw new Error(`Request error: ${error.message}`);
        }
    }
}

app.get('/api/vehicle-lookup', async (req, res) => {
    try {
        const { plate } = req.query;

        if (!plate) {
            return res.status(400).json({
                success: false,
                error: "Plate is required"
            });
        }

        // Valida formato da placa (opcional)
        if (plate.length < 6 || plate.length > 8) {
            return res.status(400).json({
                success: false,
                error: "Invalid plate format"
            });
        }

        // console.log(`Searching for plate: ${plate}`);
        const response = await searchPlate(plate);

        return res.json({
            success: true,
            data: response,
            plate: plate
        });

    } catch (error) {
        console.error("Vehicle lookup error:", error.message);

        return res.status(500).json({
            success: false,
            error: "Failed to fetch vehicle data",
            details: error.message,
            plate: req.query.plate
        });
    }
});




// ==================== ROTAS DE CONFIGURAÇÃO ====================

// Rota para buscar configuração atual
app.get('/api/config/pix-key', async (req, res) => {
    try {
        const chavePix = await getConfig('pix_key');
        res.json({
            success: true,
            chave_pix: chavePix
        });
    } catch (error) {
        console.error('Erro ao buscar chave:', error);
        res.status(500).json({ error: error.message });
    }
});

// Rota para atualizar chave Pix
app.post('/api/config/pix-key', async (req, res) => {
    try {
        const { chave_pix } = req.body;

        if (!chave_pix || chave_pix.trim() === '') {
            return res.status(400).json({
                error: "Chave Pix é obrigatória"
            });
        }

        await setConfig('pix_key', chave_pix, 'Chave Pix configurada via dashboard');

        res.json({
            success: true,
            message: "Chave Pix atualizada com sucesso",
            chave_pix: chave_pix
        });
    } catch (error) {
        console.error('Erro ao atualizar chave:', error);
        res.status(500).json({ error: error.message });
    }
});

// Rota para listar todas configurações
app.get('/api/config/all', async (req, res) => {
    try {
        const configs = await getAllConfigs();
        res.json({
            success: true,
            configs: configs
        });
    } catch (error) {
        console.error('Erro ao listar configs:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== ROTA DE CRIAÇÃO DE PAGAMENTO ====================

app.post('/api/create-payment', async (req, res) => {
    try {
        const { valor } = req.body;
        const txid = crypto.randomBytes(15).toString('hex');
        const newTxid = txid.toUpperCase()
        console.log("TXID==>",newTxid)
        console.log('Requisição recebida:', req.body);
        
        const chavePixAtual = await getConfig('pix_key');
        console.log('Chave Pix atual:', chavePixAtual);
        
        const resultado = await gerarPix({
            valor,
            chavePix: chavePixAtual,
            txid: txid || `PEDIDO${Date.now()}`
        });
        
        // Salvar no MongoDB
        const db = getDb();
        await db.collection('pagamentos').insertOne({
            txid: resultado.txid,
            valor: resultado.valor || 0,
            chave_pix: chavePixAtual,
            nome_recebedor: "FREE FLOW",
            cidade: "SAO PAULO",
            status: 'gerado',
            data_criacao: new Date(),
            metadata: JSON.stringify({ user_agent: req.headers['user-agent'], ip: req.ip })
        });

        // Atualizar estatísticas diárias
        await incrementarEstatisticasDiarias(resultado.valor || 0);

        return res.json({
            data: resultado,
            success: true,
        });
    } catch (error) {
        console.error('Erro ao gerar Pix:', error);
        return res.status(500).json({
            error: "Erro ao gerar Pix",
            details: error.message
        });
    }
});

// ==================== FUNÇÃO DE ESTATÍSTICAS ====================

async function getEstatisticasCompletas() {
    const db = getDb();
    
    // Função para converter string para número com casas decimais
    const converterParaNumero = (valor) => {
        if (valor === undefined || valor === null) return 0;
        if (typeof valor === 'number') return valor;
        if (typeof valor === 'string') {
            // Converte "68.5" para 68.5
            const numero = parseFloat(valor);
            return isNaN(numero) ? 0 : numero;
        }
        return 0;
    };
    
    // Total geral
    const totalGeral = await db.collection('pagamentos').countDocuments();
    
    // Buscar TODOS os pagamentos
    const todosPagamentos = await db.collection('pagamentos').find({}).toArray();
    
    // Calcular soma total corretamente
    let somaTotal = 0;
    for (const p of todosPagamentos) {
        somaTotal += converterParaNumero(p.valor);
    }
    
    // Total hoje
    const hojeInicio = new Date();
    hojeInicio.setHours(0, 0, 0, 0);
    const hojeFim = new Date();
    hojeFim.setHours(23, 59, 59, 999);
    
    const pagamentosHoje = await db.collection('pagamentos').find({
        data_criacao: { $gte: hojeInicio, $lte: hojeFim }
    }).toArray();
    
    let somaHoje = 0;
    for (const p of pagamentosHoje) {
        somaHoje += converterParaNumero(p.valor);
    }
    
    const hoje = {
        quantidade: pagamentosHoje.length,
        valor_total: somaHoje
    };
    
    // Estatísticas por status
    const statusMap = new Map();
    for (const p of todosPagamentos) {
        const status = p.status || 'gerado';
        const valor = converterParaNumero(p.valor);
        
        if (!statusMap.has(status)) {
            statusMap.set(status, { quantidade: 0, valor_total: 0 });
        }
        const stat = statusMap.get(status);
        stat.quantidade++;
        stat.valor_total += valor;
    }
    
    const porStatus = Array.from(statusMap.entries()).map(([status, data]) => ({
        status,
        quantidade: data.quantidade,
        valor_total: data.valor_total
    }));
    
    // Últimos 7 dias
    const seteDiasAtras = new Date();
    seteDiasAtras.setDate(seteDiasAtras.getDate() - 7);
    
    const pagamentosUltimos7Dias = await db.collection('pagamentos').find({
        data_criacao: { $gte: seteDiasAtras }
    }).toArray();
    
    const diasMap = new Map();
    for (const p of pagamentosUltimos7Dias) {
        const dataStr = p.data_criacao.toISOString().split('T')[0];
        const valor = converterParaNumero(p.valor);
        
        if (!diasMap.has(dataStr)) {
            diasMap.set(dataStr, { quantidade: 0, valor_total: 0 });
        }
        const dia = diasMap.get(dataStr);
        dia.quantidade++;
        dia.valor_total += valor;
    }
    
    const ultimos7Dias = Array.from(diasMap.entries())
        .map(([data, values]) => ({
            data,
            quantidade: values.quantidade,
            valor_total: values.valor_total
        }))
        .sort((a, b) => b.data.localeCompare(a.data));
    
    // Valor médio (ticket médio)
    let somaValores = 0;
    let quantidadeComValor = 0;
    for (const p of todosPagamentos) {
        const valor = converterParaNumero(p.valor);
        if (valor > 0) {
            somaValores += valor;
            quantidadeComValor++;
        }
    }
    const valorMedio = quantidadeComValor > 0 ? somaValores / quantidadeComValor : 0;
    
    console.log('Debug - Soma total:', somaTotal);
    console.log('Debug - Quantidade:', totalGeral);
    console.log('Debug - Ticket médio:', valorMedio);
    
    return {
        total_gerados: totalGeral,
        valor_total: somaTotal,  // Adicionar campo valor_total
        hoje: {
            quantidade: hoje.quantidade,
            valor_total: hoje.valor_total
        },
        por_status: porStatus,
        ultimos_7_dias: ultimos7Dias,
        valor_medio: valorMedio
    };
}
// ==================== ROTAS DE ESTATÍSTICAS ====================

// Rota para consultar estatísticas
app.get('/api/payment-stats', async (req, res) => {
    try {
        const stats = await getEstatisticasCompletas();
        
        // Garantir que os valores são números com 2 casas decimais
        const response = {
            success: true,
            data: {
                total_gerados: Number(stats.total_gerados) || 0,
                valor_total: Number(stats.valor_total) || 0,
                valor_medio: Number(stats.valor_medio) || 0,
                hoje: {
                    quantidade: Number(stats.hoje.quantidade) || 0,
                    valor_total: Number(stats.hoje.valor_total) || 0
                },
                por_status: stats.por_status,
                ultimos_7_dias: stats.ultimos_7_dias
            },
            timestamp: new Date().toISOString()
        };
        
        res.json(response);
    } catch (error) {
        console.error('Erro ao buscar estatísticas:', error);
        res.status(500).json({
            error: "Erro ao buscar estatísticas",
            details: error.message
        });
    }
});

// Rota para dashboard com estatísticas detalhadas
app.get('/api/admin/dashboard', async (req, res) => {
    try {
        const db = getDb();
        
        const agora = new Date();
        const inicioMesAtual = new Date(agora.getFullYear(), agora.getMonth(), 1);
        const inicioMesAnterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
        const fimMesAnterior = new Date(agora.getFullYear(), agora.getMonth(), 0);
        
        // Estatísticas do mês atual
        const pagamentosMesAtual = await db.collection('pagamentos').find({
            data_criacao: { $gte: inicioMesAtual }
        }).toArray();
        
        const mesAtual = {
            total_pagamentos: pagamentosMesAtual.length,
            valor_total: pagamentosMesAtual.reduce((sum, p) => sum + (p.valor || 0), 0),
            valor_medio: pagamentosMesAtual.length > 0 
                ? pagamentosMesAtual.reduce((sum, p) => sum + (p.valor || 0), 0) / pagamentosMesAtual.length 
                : 0
        };
        
        // Estatísticas do mês anterior
        const pagamentosMesAnterior = await db.collection('pagamentos').find({
            data_criacao: { $gte: inicioMesAnterior, $lte: fimMesAnterior }
        }).toArray();
        
        const mesAnterior = {
            total_pagamentos: pagamentosMesAnterior.length,
            valor_total: pagamentosMesAnterior.reduce((sum, p) => sum + (p.valor || 0), 0)
        };
        
        // Crescimento percentual
        const crescimento = mesAnterior.total_pagamentos > 0
            ? ((mesAtual.total_pagamentos - mesAnterior.total_pagamentos) / mesAnterior.total_pagamentos * 100).toFixed(2)
            : mesAtual.total_pagamentos > 0 ? 100 : 0;
        
        // Últimos 10 pagamentos
        const ultimosPagamentos = await db.collection('pagamentos')
            .find({})
            .sort({ data_criacao: -1 })
            .limit(10)
            .toArray();
        
        res.json({
            success: true,
            data: {
                mes_atual: mesAtual,
                mes_anterior: mesAnterior,
                crescimento_percentual: parseFloat(crescimento),
                ultimos_pagamentos: ultimosPagamentos
            }
        });
    } catch (error) {
        console.error('Erro ao buscar dados do dashboard:', error);
        res.status(500).json({
            error: "Erro ao buscar dados do dashboard",
            details: error.message
        });
    }
});

// ==================== ROTA DE LISTAGEM COM PAGINAÇÃO ====================

app.get('/api/payments', async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 50;
        const search = req.query.search || '';
        const skip = (page - 1) * limit;
        
        const db = getDb();
        
        let query = {};
        if (search) {
            query = { txid: { $regex: search, $options: 'i' } };
        }
        
        const payments = await db.collection('pagamentos')
            .find(query)
            .sort({ data_criacao: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();
        
        const total = await db.collection('pagamentos').countDocuments(query);
        
        res.json({
            success: true,
            data: payments,
            pagination: {
                page,
                limit,
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Erro ao listar pagamentos:', error);
        res.status(500).json({
            error: "Erro ao listar pagamentos",
            details: error.message
        });
    }
});

// ==================== ROTA PARA BUSCAR PAGAMENTO ESPECÍFICO ====================

app.get('/api/payment/:txid', async (req, res) => {
    try {
        const { txid } = req.params;
        const db = getDb();
        
        const payment = await db.collection('pagamentos').findOne({ txid });
        
        if (!payment) {
            return res.status(404).json({
                success: false,
                error: "Pagamento não encontrado"
            });
        }
        
        res.json({
            success: true,
            data: payment
        });
    } catch (error) {
        console.error('Erro ao buscar pagamento:', error);
        res.status(500).json({
            error: "Erro ao buscar pagamento",
            details: error.message
        });
    }
});

// ==================== ROTA DE EXPORTAÇÃO ====================

app.get('/api/export-payments', async (req, res) => {
    try {
        const db = getDb();
        const payments = await db.collection('pagamentos')
            .find({})
            .sort({ data_criacao: -1 })
            .toArray();
        
        // Converter para CSV
        const csv = [
            ['TXID', 'Valor', 'Status', 'Data Criação', 'Chave Pix'].join(','),
            ...payments.map(p => [
                p.txid,
                p.valor,
                p.status,
                p.data_criacao ? new Date(p.data_criacao).toISOString() : '',
                p.chave_pix || ''
            ].join(','))
        ].join('\n');
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=pagamentos_${Date.now()}.csv`);
        res.send(csv);
    } catch (error) {
        console.error('Erro ao exportar:', error);
        res.status(500).json({ error: error.message });
    }
});



app.get('/api/healthy', (req, res) => {
    return res.status(200).json({ message: "✅🏴‍☠️🏴‍☠️ API IS UP AND WORKING.." })
})

const PORT = process.env.PORT || 5004;


app.listen(PORT, () => {
    console.log("Server is running....")
})