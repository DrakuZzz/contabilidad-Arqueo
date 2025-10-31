let arqueoActivo = null; 
let canvasResp, ctxResp, dibujandoResp = false;
let canvasAuto, ctxAuto, dibujandoAuto = false;

// -------------------
// INICIALIZACIÓN
// -------------------
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById("fecha-arqueo").textContent = new Date().toLocaleDateString("es-MX");

    cargarDenominaciones();
    cargarSaldoCaja();
    cargarHistorialArqueos();
    inicializarFirmasCanvas();

    const btnGuardar = document.getElementById("btn-guardar-arqueo");
    if(btnGuardar) btnGuardar.addEventListener("click", () => {
        document.getElementById("firmaModal").style.display = "block";
    });

    document.getElementById("firmarCancelar").addEventListener("click", () => {
        document.getElementById("firmaModal").style.display = "none";
        limpiarFirmas();
    });

    document.getElementById("firmarGuardar").addEventListener("click", async () => {
        if(!firmaDibujada(canvasResp)) { alert("Debe firmar el responsable"); return; }
        if(!firmaDibujada(canvasAuto)) { alert("Debe firmar el autorizador"); return; }

        document.getElementById("firmaModal").style.display = "none";
        limpiarFirmas();

        // Guardar arqueo normalmente (backend no pide firmas)
        await guardarArqueo();
    });
});

// -------------------
// CARGA DE DENOMINACIONES
// -------------------
async function cargarDenominaciones() {
    try {
        const res = await fetch('/api/arqueo/denominaciones');
        const data = await res.json();
        if(!data.success) return;

        const billetesTbody = document.getElementById('tabla-billetes');
        const monedasTbody = document.getElementById('tabla-monedas');
        billetesTbody.innerHTML = '';
        monedasTbody.innerHTML = '';

        data.data.forEach(d => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${d.descripcion}</td>
                <td class="text-center">
                    <input type="number" min="0" value="0" data-id="${d.id_denom}" data-valor="${d.valor}" data-tipo="${d.tipo}" class="cantidad">
                </td>
                <td class="text-right total">$0.00</td>
            `;
            if(d.tipo === 'billete') billetesTbody.appendChild(row);
            else monedasTbody.appendChild(row);
        });

        document.querySelectorAll('.cantidad').forEach(input => {
            input.addEventListener('input', calcularTotales);
        });

        calcularTotales();
    } catch(err) {
        console.error("Error al cargar denominaciones:", err);
    }
}

// -------------------
// CÁLCULO DE TOTALES
// -------------------
function calcularTotales() {
    let totalGeneral = 0;
    document.querySelectorAll("tbody tr").forEach(fila => {
        const input = fila.querySelector("input.cantidad");
        const totalCelda = fila.querySelector(".total");
        const cantidad = parseFloat(input.value) || 0;
        const valor = parseFloat(input.dataset.valor);
        const subtotal = cantidad * valor;
        totalCelda.textContent = `$${subtotal.toFixed(2)}`;
        totalGeneral += subtotal;
    });

    const sumaTotalElement = document.getElementById("suma-total");
    const saldoContable = parseFloat(document.getElementById('saldo_contable')?.value) || 0;
    const diferencia = totalGeneral - saldoContable;

    // Solo mostrar el total y diferencia, quitar "CUADRADO"
    if(diferencia === 0) sumaTotalElement.textContent = `$${totalGeneral.toFixed(2)}`;
    else if(diferencia > 0) sumaTotalElement.textContent = `$${totalGeneral.toFixed(2)} (+$${diferencia.toFixed(2)})`;
    else sumaTotalElement.textContent = `$${totalGeneral.toFixed(2)} (-$${Math.abs(diferencia).toFixed(2)})`;
}

// -------------------
// CARGAR SALDO DE CAJA
// -------------------
async function cargarSaldoCaja() {
    try {
        const res = await fetch('/api/arqueo/saldo-caja');
        const data = await res.json();
        if(data.success) {
            const saldo = parseFloat(data.saldo).toFixed(2);
            document.getElementById('total-caja').textContent = `$${saldo}`;
            if(document.getElementById('saldo_contable')) {
                document.getElementById('saldo_contable').value = saldo;
            }
        }
    } catch(err) {
        console.error("Error al cargar saldo contable:", err);
    }
}

// -------------------
// GUARDAR ARQUEO
// -------------------
async function guardarArqueo(firmaResp, firmaAuto) {
    const saldo_contable = parseFloat(document.getElementById('saldo_contable')?.value) || 0;
    const responsable = document.getElementById('nombre-responsable')?.value.trim();
    if(!responsable){ alert("Debe ingresar el nombre del responsable."); return; }

    const detalles = Array.from(document.querySelectorAll('.cantidad')).map(input => ({
        id_denom: parseInt(input.dataset.id),
        valor: parseFloat(input.dataset.valor),
        cantidad: parseInt(input.value) || 0,
        tipo: input.dataset.tipo,
        descripcion: input.closest('tr').children[0].textContent
    })).filter(d => d.cantidad > 0);

    if(detalles.length === 0){ alert("Debes ingresar al menos una cantidad."); return; }

    try {
        const res = await fetch('/api/arqueo/add', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({
                responsable,
                saldo_contable,
                detalles
            })
        });
        const data = await res.json();
        if(data.success) {
            alert(`Arqueo guardado! Total: $${data.total_contado.toFixed(2)}, Diferencia: $${data.diferencia.toFixed(2)}`);

            // Limpiar contenedores después de guardar
            document.getElementById('tabla-billetes').innerHTML = '';
            document.getElementById('tabla-monedas').innerHTML = '';
            document.getElementById('suma-total').textContent = '';
            document.getElementById('detalle-arqueo-container').innerHTML = '';
            document.getElementById('historial-arqueos').innerHTML = '';
            document.getElementById('nombre-responsable').value = '';

            cargarDenominaciones();
            cargarHistorialArqueos();

        } else alert(data.message || "Error al guardar arqueo");
    } catch(err){ 
        console.error(err); 
        alert("Error al guardar arqueo"); 
    }
}

// -------------------
// CARGAR HISTORIAL ARQUEOS
// -------------------
async function cargarHistorialArqueos() {
    const contenedor = document.getElementById('historial-arqueos');
    contenedor.innerHTML = '<p>Cargando arqueos...</p>';

    try {
        const res = await fetch('/api/arqueo/arqueos');
        const data = await res.json();
        if(!data.success || !data.data || data.data.length === 0) {
            contenedor.innerHTML = '<p>No hay arqueos registrados.</p>';
            return;
        }

        const botonesContainer = document.createElement('div');
        botonesContainer.className = 'botones-arqueos';
        const detalleContainer = document.createElement('div');
        detalleContainer.id = 'detalle-arqueo-container';
        contenedor.innerHTML = '';
        contenedor.appendChild(botonesContainer);
        contenedor.appendChild(detalleContainer);

        data.data.forEach(arqueo => {
            const diff = parseFloat(arqueo.diferencia);
            const diffClass = diff === 0 ? 'diferencia-cero' : diff > 0 ? 'diferencia-positiva' : 'diferencia-negativa';
            const diffText = diff === 0 ? '✓' : diff > 0 ? `+$${Math.abs(diff).toFixed(2)}` : `-$${Math.abs(diff).toFixed(2)}`;
            const fechaObj = new Date(arqueo.fecha);
            const fechaForm = fechaObj.toLocaleDateString('es-MX');

            const btn = document.createElement('button');
            btn.className = `btn-arqueo ${diffClass}`;
            btn.innerHTML = `<strong>${fechaForm} ${arqueo.hora.split('.')[0]}</strong><br>
                             <small>${arqueo.responsable}</small><br>
                             <span class="diferencia">${diffText}</span>`;
            btn.addEventListener('click', () => {
                if(arqueoActivo === arqueo.id_arqueo) {
                    arqueoActivo = null;
                    btn.classList.remove('active');
                    detalleContainer.innerHTML = '';
                } else {
                    arqueoActivo = arqueo.id_arqueo;
                    document.querySelectorAll('.btn-arqueo').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    cargarDetalleArqueo(arqueo.id_arqueo);
                }
            });

            const wrapper = document.createElement('div');
            wrapper.appendChild(btn);
            botonesContainer.appendChild(wrapper);
        });
    } catch(err) {
        console.error("Error al cargar historial:", err);
        contenedor.innerHTML = '<p>Error al cargar historial.</p>';
    }
}

// -------------------
// DETALLE ARQUEO
// -------------------
async function cargarDetalleArqueo(idArqueo) {
    const detalleContainer = document.getElementById('detalle-arqueo-container');
    try {
        const res = await fetch(`/api/arqueo/detalle/${idArqueo}`);
        const data = await res.json();
        if(!data.success) { detalleContainer.innerHTML = '<p>Error al cargar detalle.</p>'; return; }

        const arqueo = data.data.arqueo;
        const detalles = data.data.detalles;

        let html = `<div class="detalle-arqueo">
            <h4>Arqueo #${arqueo.id_arqueo} - ${new Date(arqueo.fecha).toLocaleDateString('es-MX')}</h4>
            <p><strong>Responsable:</strong> ${arqueo.responsable}</p>
            <p><strong>Saldo contable:</strong> $${parseFloat(arqueo.saldo_contable).toFixed(2)}</p>
            <p><strong>Total contado:</strong> $${parseFloat(arqueo.total_contado).toFixed(2)}</p>
            <p><strong>Diferencia:</strong> $${parseFloat(arqueo.diferencia).toFixed(2)}</p>
        `;

        if(detalles.length > 0){
            html += `<h5>Desglose de efectivo:</h5>
                <table>
                    <thead><tr>
                        <th>Tipo</th><th>Denominación</th><th class="text-center">Cantidad</th><th class="text-right">Subtotal</th>
                    </tr></thead><tbody>`;
            detalles.forEach(d => {
                html += `<tr>
                    <td>${d.tipo === 'billete' ? 'Billete' : 'Moneda'}</td>
                    <td>${d.descripcion}</td>
                    <td class="text-center">${d.cantidad}</td>
                    <td class="text-right">$${parseFloat(d.subtotal).toFixed(2)}</td>
                </tr>`;
            });
            html += `</tbody></table>`;
        }
        html += `</div>`;
        detalleContainer.innerHTML = html;
    } catch(err) {
        console.error("Error al cargar detalle:", err);
        detalleContainer.innerHTML = '<p>Error al cargar detalle del arqueo.</p>';
    }
}

// -------------------
// FIRMA DIGITAL (solo pedir, no enviar ni generar PDF)
// -------------------
function inicializarFirmasCanvas() {
    canvasResp = document.getElementById("firma-responsable");
    ctxResp = canvasResp.getContext("2d");
    canvasResp.width = 400; canvasResp.height = 150;
    canvasResp.style.border = "1px solid #000";

    canvasResp.addEventListener('mousedown', e => { dibujandoResp = true; ctxResp.moveTo(e.offsetX, e.offsetY); });
    canvasResp.addEventListener('mousemove', e => { if(dibujandoResp){ ctxResp.lineTo(e.offsetX, e.offsetY); ctxResp.stroke(); } });
    canvasResp.addEventListener('mouseup', () => dibujandoResp = false);
    canvasResp.addEventListener('mouseout', () => dibujandoResp = false);

    canvasAuto = document.getElementById("firma-autorizador");
    ctxAuto = canvasAuto.getContext("2d");
    canvasAuto.width = 400; canvasAuto.height = 150;
    canvasAuto.style.border = "1px solid #000";

    canvasAuto.addEventListener('mousedown', e => { dibujandoAuto = true; ctxAuto.moveTo(e.offsetX, e.offsetY); });
    canvasAuto.addEventListener('mousemove', e => { if(dibujandoAuto){ ctxAuto.lineTo(e.offsetX, e.offsetY); ctxAuto.stroke(); } });
    canvasAuto.addEventListener('mouseup', () => dibujandoAuto = false);
    canvasAuto.addEventListener('mouseout', () => dibujandoAuto = false);
}

function limpiarFirmas() {
    ctxResp.clearRect(0, 0, canvasResp.width, canvasResp.height);
    ctxAuto.clearRect(0, 0, canvasAuto.width, canvasAuto.height);
}

function firmaDibujada(canvas) {
    const blank = document.createElement('canvas');
    blank.width = canvas.width; blank.height = canvas.height;
    return canvas.toDataURL() !== blank.toDataURL();
}
