import { pool } from "../models/db.js";

// ===============================
// Obtener todas las denominaciones
// ===============================
export const getDenominaciones = async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT id_denom, tipo, valor, descripcion
            FROM Denominaciones
            ORDER BY valor DESC
        `);

        res.json({ success: true, data: rows });
    } catch (err) {
        console.error("Error al obtener denominaciones:", err);
        res.status(500).json({
            success: false,
            message: "Error al obtener denominaciones"
        });
    }
};

// Obtener saldo contable REAL de Caja (cuenta 1.1.1) - Igual que libro mayor
export const getSaldoCaja = async (req, res) => {
    try {
        // 1. Obtener saldo inicial (Apertura + movimientos previos)
        const [saldoInicialRows] = await pool.query(`
            SELECT 
                COALESCE(a.Monto, 0) + 
                COALESCE(prev.saldo_previo, 0) AS saldo_inicial_neto
            FROM catalogo_cuentas cc
            LEFT JOIN Apertura a ON cc.id_cuenta = a.id_cuenta
            LEFT JOIN (
                SELECT 
                    df2.id_cuenta,
                    (COALESCE(SUM(CASE WHEN df2.tipo_movimiento = 'debe' THEN df2.monto ELSE 0 END), 0) - 
                     COALESCE(SUM(CASE WHEN df2.tipo_movimiento = 'haber' THEN df2.monto ELSE 0 END), 0)) AS saldo_previo
                FROM Detalles_Factura df2
                INNER JOIN Facturas f2 ON df2.id_factura = f2.id_factura
                WHERE f2.fecha < CURDATE() AND df2.id_cuenta = '1.1.1'
                GROUP BY df2.id_cuenta
            ) prev ON cc.id_cuenta = prev.id_cuenta
            WHERE cc.id_cuenta = '1.1.1'
        `);

        const saldoInicialNeto = saldoInicialRows.length > 0 ? parseFloat(saldoInicialRows[0].saldo_inicial_neto) : 0;

        // 2. Obtener movimientos del día actual
        const [movimientosRows] = await pool.query(`
            SELECT 
                tipo_movimiento,
                SUM(monto) as total_movimiento
            FROM Detalles_Factura df
            INNER JOIN Facturas f ON df.id_factura = f.id_factura
            WHERE df.id_cuenta = '1.1.1' AND f.fecha = CURDATE()
            GROUP BY tipo_movimiento
        `);

        let totalDebeHoy = 0;
        let totalHaberHoy = 0;

        movimientosRows.forEach(row => {
            if (row.tipo_movimiento === 'debe') {
                totalDebeHoy = parseFloat(row.total_movimiento);
            } else if (row.tipo_movimiento === 'haber') {
                totalHaberHoy = parseFloat(row.total_movimiento);
            }
        });

        // 3. Calcular saldo final (igual que en libro mayor)
        const saldoFinalNeto = saldoInicialNeto + totalDebeHoy - totalHaberHoy;

        res.json({
            success: true,
            saldo: saldoFinalNeto,
            detalle: {
                saldo_inicial: saldoInicialNeto,
                movimientos_debe_hoy: totalDebeHoy,
                movimientos_haber_hoy: totalHaberHoy,
                saldo_final: saldoFinalNeto
            }
        });

    } catch (err) {
        console.error("Error al obtener saldo de caja:", err);
        res.status(500).json({
            success: false,
            message: "Error al obtener saldo de caja"
        });
    }
};


// ===============================
// Registrar un arqueo de caja
// ===============================
export const addArqueo = async (req, res) => {
    const conn = await pool.getConnection();
    try {
        const {
            responsable,
            saldo_contable,
            observaciones,
            detalles // Array de { id_denom, valor, cantidad }
        } = req.body;

        if (!responsable || !Array.isArray(detalles) || detalles.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Datos incompletos para el arqueo"
            });
        }

        // Calcular total contado
        const total_contado = detalles.reduce((acc, item) => acc + (item.valor * item.cantidad), 0);
        const diferencia = total_contado - parseFloat(saldo_contable || 0);

        await conn.beginTransaction();

        // Insertar arqueo principal
        const [arqueoResult] = await conn.query(`
            INSERT INTO Arqueos_Caja (fecha, hora, responsable, saldo_contable, total_contado, diferencia, observaciones, estado)
            VALUES (CURDATE(), CURTIME(), ?, ?, ?, ?, ?, 'abierto')
        `, [responsable, saldo_contable, total_contado, diferencia, observaciones || null]);

        const id_arqueo = arqueoResult.insertId;

        // Insertar detalles
        const values = detalles
            .filter(d => d.cantidad > 0)
            .map(d => [id_arqueo, d.id_denom, d.valor, d.cantidad]);

        if (values.length > 0) {
            await conn.query(`
                INSERT INTO Detalle_Arqueo (id_arqueo, id_denom, valor, cantidad)
                VALUES ?
            `, [values]);
        }

        await conn.commit();

        res.json({
            success: true,
            message: "Arqueo guardado correctamente",
            id_arqueo,
            total_contado,
            diferencia
        });
    } catch (err) {
        await conn.rollback();
        console.error("Error al registrar arqueo:", err);
        res.status(500).json({
            success: false,
            message: "Error al registrar el arqueo"
        });
    } finally {
        conn.release();
    }
};

// ===============================
// Obtener arqueos con resumen
// ===============================
export const getArqueos = async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT id_arqueo, fecha, hora, responsable, saldo_contable, total_contado, diferencia, estado
            FROM Arqueos_Caja
            ORDER BY fecha DESC, hora DESC
        `);
        res.json({ success: true, data: rows });
    } catch (err) {
        console.error("Error al obtener arqueos:", err);
        res.status(500).json({
            success: false,
            message: "Error al obtener arqueos"
        });
    }
};

// ===============================
// Obtener detalle completo de un arqueo
// ===============================
export const getDetalleArqueo = async (req, res) => {
    try {
        const { id } = req.params;
        
        // 1. Obtener información principal del arqueo
        const [arqueoRows] = await pool.query(`
            SELECT id_arqueo, fecha, hora, responsable, saldo_contable, total_contado, diferencia, observaciones, estado
            FROM Arqueos_Caja 
            WHERE id_arqueo = ?
        `, [id]);

        if (arqueoRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Arqueo no encontrado"
            });
        }

        // 2. Obtener detalles de denominaciones (billetes y monedas contados)
        const [detalleRows] = await pool.query(`
            SELECT d.descripcion, d.tipo, da.valor, da.cantidad, da.subtotal
            FROM Detalle_Arqueo da
            INNER JOIN Denominaciones d ON da.id_denom = d.id_denom
            WHERE da.id_arqueo = ?
            ORDER BY d.tipo DESC, d.valor DESC
        `, [id]);

        res.json({
            success: true,
            data: {
                arqueo: arqueoRows[0],
                detalles: detalleRows
            }
        });

    } catch (err) {
        console.error("Error al obtener detalle del arqueo:", err);
        res.status(500).json({
            success: false,
            message: "Error al obtener el detalle del arqueo"
        });
    }
};

