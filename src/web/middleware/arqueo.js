// Fecha actual
document.getElementById("fecha-arqueo").textContent = new Date().toLocaleDateString("es-MX");

// Cargar denominaciones desde backend
async function cargarDenominaciones() {
    try {
        const res = await fetch('/api/arqueo/denominaciones');
        const data = await res.json();
        if (!data.success) return;

        const billetesTbody = document.getElementById('tabla-billetes');
        const monedasTbody = document.getElementById('tabla-monedas');

        billetesTbody.innerHTML = '';
        monedasTbody.innerHTML = '';

        data.data.forEach(d => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${d.descripcion}</td>
                <td class="text-center">
                    <input type="number" min="0" value="0" data-id="${d.id_denom}" data-valor="${d.valor}" class="cantidad">
                </td>
                <td class="text-right total">$0.00</td>
            `;
            if (d.tipo === 'billete') billetesTbody.appendChild(row);
            else monedasTbody.appendChild(row);
        });

        // Escuchar cambios en todos los inputs
        document.querySelectorAll('.cantidad').forEach(input => {
            input.addEventListener('input', calcularTotales);
        });

    } catch (err) {
        console.error("Error al cargar denominaciones:", err);
    }
}

// Calcular totales - CORREGIDO
function calcularTotales() {
    let totalGeneral = 0;
    
    // Calcular solo el total contado (billetes + monedas)
    document.querySelectorAll("tbody tr").forEach(fila => {
        const input = fila.querySelector("input.cantidad");
        const totalCelda = fila.querySelector(".total");
        const cantidad = parseFloat(input.value) || 0;
        const valor = parseFloat(input.dataset.valor);
        const subtotal = cantidad * valor;
        totalCelda.textContent = `$${subtotal.toFixed(2)}`;
        totalGeneral += subtotal;
    });

    // Solo actualizar el total contado, NO el saldo de caja
    document.getElementById("suma-total").textContent = `$${totalGeneral.toFixed(2)}`;
    
    // Obtener saldo contable desde el backend (no modificarlo)
    const saldoContable = parseFloat(document.getElementById('saldo_contable').value) || 0;
    
    // Mostrar comparación
    const diferencia = totalGeneral - saldoContable;
    
    // Cambiar color según la diferencia
    const sumaTotalElement = document.getElementById("suma-total");
    if (diferencia === 0) {
        sumaTotalElement.style.color = "green";
        sumaTotalElement.innerHTML = `$${totalGeneral.toFixed(2)} <span style="color: green;">✓ CUADRADO</span>`;
    } else if (diferencia > 0) {
        sumaTotalElement.style.color = "blue";
        sumaTotalElement.innerHTML = `$${totalGeneral.toFixed(2)} <span style="color: blue;">(+$${Math.abs(diferencia).toFixed(2)})</span>`;
    } else {
        sumaTotalElement.style.color = "red";
        sumaTotalElement.innerHTML = `$${totalGeneral.toFixed(2)} <span style="color: red;">(-$${Math.abs(diferencia).toFixed(2)})</span>`;
    }
}

// Guardar arqueo
async function guardarArqueo() {
    const responsable = document.getElementById('responsable').value;
    const saldo_contable = parseFloat(document.getElementById('saldo_contable').value) || 0;
    const observaciones = document.getElementById('observaciones').value;

    const detalles = Array.from(document.querySelectorAll('.cantidad'))
        .map(input => ({
            id_denom: parseInt(input.dataset.id),
            valor: parseFloat(input.dataset.valor),
            cantidad: parseInt(input.value) || 0
        }))
        .filter(d => d.cantidad > 0);

    if (!responsable || detalles.length === 0) {
        alert("Debes ingresar responsable y al menos una cantidad de billete/moneda.");
        return;
    }

    try {
        const res = await fetch('/api/arqueo/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ responsable, saldo_contable, observaciones, detalles })
        });
        const data = await res.json();

        if (data.success) {
            alert(`Arqueo guardado correctamente! Total: $${data.total_contado.toFixed(2)}, Diferencia: $${data.diferencia.toFixed(2)}`);
            // Reiniciar formulario
            cargarDenominaciones();
            document.getElementById('responsable').value = '';
            document.getElementById('observaciones').value = '';
            // Recargar historial
            cargarHistorialArqueos();
        } else {
            alert(data.message || "Error al guardar arqueo");
        }
    } catch (err) {
        console.error("Error al guardar arqueo:", err);
        alert("Error al guardar arqueo");
    }
}

async function cargarSaldoCaja() {
    try {
        const res = await fetch('/api/arqueo/saldo-caja');
        const data = await res.json();
        if (data.success) {
            const saldo = data.saldo.toFixed(2);
            document.getElementById('total-caja').textContent = `$${saldo}`;
            document.getElementById('saldo_contable').value = saldo;
        }
    } catch (err) {
        console.error("Error al cargar saldo contable:", err);
    }
}

// Cargar historial de arqueos como botones
async function cargarHistorialArqueos() {
    try {
        const res = await fetch('/api/arqueo/arqueos');
        const data = await res.json();
        
        if (!data.success || !data.data || data.data.length === 0) {
            document.getElementById('historial-arqueos').innerHTML = '<p>No hay arqueos registrados.</p>';
            return;
        }

        let html = '<div class="botones-arqueos">';

        // En la función cargarHistorialArqueos, actualiza esta parte:
            data.data.forEach(arqueo => {
                const diferencia = parseFloat(arqueo.diferencia);
                const diferenciaClass = diferencia === 0 ? 'diferencia-cero' : 
                                    diferencia > 0 ? 'diferencia-positiva' : 'diferencia-negativa';
                const diferenciaText = diferencia === 0 ? '✓' : 
                                    diferencia > 0 ? `+$${Math.abs(diferencia).toFixed(2)}` : `-$${Math.abs(diferencia).toFixed(2)}`;

                // Formatear fecha correctamente
                const fechaObj = new Date(arqueo.fecha);
                const fechaFormateada = fechaObj.toLocaleDateString('es-MX');
                const horaFormateada = arqueo.hora.split('.')[0]; // Remueve los milisegundos

                html += `
                    <button class="btn-arqueo ${diferenciaClass}" onclick="cargarDetalleArqueo(${arqueo.id_arqueo})">
                        <strong>${fechaFormateada} ${horaFormateada}</strong><br>
                        <small>${arqueo.responsable}</small><br>
                        <span class="diferencia">${diferenciaText}</span>
                    </button>
                `;
            });
        html += '</div><div id="detalle-arqueo-container"></div>';

        document.getElementById('historial-arqueos').innerHTML = html;

    } catch (err) {
        console.error("Error al cargar historial de arqueos:", err);
        document.getElementById('historial-arqueos').innerHTML = '<p>Error al cargar el historial.</p>';
    }
}

// Cargar detalle de un arqueo específico con toggle
async function cargarDetalleArqueo(idArqueo) {
    const detalleContainer = document.getElementById('detalle-arqueo-container');
    const arqueoActual = detalleContainer.getAttribute('data-arqueo-actual');
    
    // Si ya está mostrando este arqueo, lo cerramos
    if (arqueoActual === idArqueo.toString()) {
        detalleContainer.innerHTML = '';
        detalleContainer.removeAttribute('data-arqueo-actual');
        return;
    }
    
    try {
        const res = await fetch(`/api/arqueo/detalle/${idArqueo}`);
        const data = await res.json();
        
        if (!data.success) {
            detalleContainer.innerHTML = '<p>Error al cargar el detalle del arqueo.</p>';
            detalleContainer.setAttribute('data-arqueo-actual', idArqueo);
            return;
        }

        const arqueo = data.data.arqueo;
        const detalles = data.data.detalles;

        // Formatear fecha correctamente
        const fechaObj = new Date(arqueo.fecha);
        const fechaFormateada = fechaObj.toLocaleDateString('es-MX');
        const horaFormateada = arqueo.hora.split('.')[0];

        let html = `
            <div class="detalle-arqueo">
                <div class="detalle-header">
                    <h4>Detalle del Arqueo #${arqueo.id_arqueo} - ${fechaFormateada} ${horaFormateada}</h4>
                    <button class="btn-cerrar" onclick="cerrarDetalleArqueo()">× Cerrar</button>
                </div>
                <p><strong>Responsable:</strong> ${arqueo.responsable}</p>
                <p><strong>Saldo contable:</strong> $${parseFloat(arqueo.saldo_contable).toFixed(2)}</p>
                <p><strong>Total contado:</strong> $${parseFloat(arqueo.total_contado).toFixed(2)}</p>
                <p><strong>Diferencia:</strong> $${parseFloat(arqueo.diferencia).toFixed(2)}</p>
                <p><strong>Estado:</strong> ${arqueo.estado.toUpperCase()}</p>
                ${arqueo.observaciones ? `<p><strong>Observaciones:</strong> ${arqueo.observaciones}</p>` : ''}
        `;

        // Agregar detalles de billetes y monedas
        if (detalles.length > 0) {
            html += `
                <h5>Desglose de Efectivo:</h5>
                <table>
                    <thead>
                        <tr>
                            <th>Tipo</th>
                            <th>Denominación</th>
                            <th class="text-center">Cantidad</th>
                            <th class="text-right">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>
            `;

            detalles.forEach(detalle => {
                html += `
                    <tr>
                        <td>${detalle.tipo === 'billete' ? 'Billete' : 'Moneda'}</td>
                        <td>${detalle.descripcion}</td>
                        <td class="text-center">${detalle.cantidad}</td>
                        <td class="text-right">$${parseFloat(detalle.subtotal).toFixed(2)}</td>
                    </tr>
                `;
            });

            html += `
                    </tbody>
                </table>
            `;
        } else {
            html += `<p>No hay detalles registrados para este arqueo.</p>`;
        }

        html += `</div>`;

        detalleContainer.innerHTML = html;
        detalleContainer.setAttribute('data-arqueo-actual', idArqueo);

    } catch (err) {
        console.error("Error al cargar detalle del arqueo:", err);
        detalleContainer.innerHTML = '<p>Error al cargar el detalle.</p>';
        detalleContainer.setAttribute('data-arqueo-actual', idArqueo);
    }
}

// Función para cerrar el detalle
function cerrarDetalleArqueo() {
    const detalleContainer = document.getElementById('detalle-arqueo-container');
    detalleContainer.innerHTML = '';
    detalleContainer.removeAttribute('data-arqueo-actual');
}

// Inicializar
cargarDenominaciones();
cargarSaldoCaja();
cargarHistorialArqueos();