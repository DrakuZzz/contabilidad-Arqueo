import express from "express";
import {
    getDenominaciones,
    addArqueo,
    getArqueos,
    getDetalleArqueo,
    getSaldoCaja
} from "../controllers/arqueocontroller.js";

const router = express.Router();

router.get("/denominaciones", getDenominaciones);
router.post("/add", addArqueo);
router.get("/arqueos", getArqueos);
router.get("/detalle/:id", getDetalleArqueo);
router.get("/saldo-caja", getSaldoCaja);

export default router;
