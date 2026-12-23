import test from "node:test";
import assert from "node:assert/strict";
import { canImportStaffingForPlatform, prepareStaffingImport } from "../server/staffingImport.js";
const payload = {platformId:"entel_b2b",campaign:"RUC 10",rows:[{Nombres:"Jose Luis",Apellidos:"Perez Ruiz",DNI:"01234567",Perfil:"asesor"}]};
test("import links advisor and user, preserving DNI and campaign",()=>{
  const result = prepareStaffingImport(payload,[],[]);
  assert.equal(result.users[0].usuario,"jose.perez");
  assert.equal(result.users[0].correo,"jose.perez@automatizate.pe");
  assert.equal(result.users[0].rol,"asesor");
  assert.equal(result.users[0].mustChangePassword,true);
  assert.equal(result.staffing[0].dni,"01234567");
  assert.equal(result.staffing[0].usuarioAsignado,result.users[0].usuario);
  assert.equal(result.preview[0].usuario,"jose.perez");
  assert.equal(result.preview[0].correo,"jose.perez@automatizate.pe");
  assert.equal(result.staffing[0].campaign,"RUC 10");
});
test("reimport does not duplicate rows or reset existing passwords",()=>{
  const first = prepareStaffingImport(payload,[],[]);
  first.users[0].passwordHash="unchanged";
  const second = prepareStaffingImport(payload,first.staffing,first.users);
  assert.equal(second.added,0);
  assert.equal(second.users.length,1);
  assert.equal(second.users[0].passwordHash,"unchanged");
});
test("same name on different people gets a distinct login",()=>{
  const result = prepareStaffingImport(payload,[],[{usuario:"cuenta.existente",correo:"jose.perez@automatizate.pe",nombre:"Otra persona",dni:"99999999",rol:"asesor"}]);
  assert.equal(result.users[1].usuario,"jose.perez2");
});
test("invalid rows, roles and campaigns are rejected before writing",()=>{
  for (const change of [{DNI:"bad"},{Perfil:"admin"},{Nombres:""}]) assert.throws(()=>prepareStaffingImport({...payload,rows:[{...payload.rows[0],...change}]},[],[]));
  assert.throws(()=>prepareStaffingImport({...payload,campaign:""},[],[]));
  assert.throws(()=>prepareStaffingImport({...payload,rows:[...payload.rows,...payload.rows]},[],[]));
});
test("import into Culqi preserves unrelated Entel records",()=>{
  const existing={asesor:"Otro",dni:"99999999",clientId:"entel_b2b"};
  const result=prepareStaffingImport({...payload,platformId:"culqi_bcp",campaign:"POS"},[existing],[]);
  assert.deepEqual(result.staffing[0],existing);
  assert.deepEqual(result.users[0].platformAccess,["culqi_bcp"]);
});

test("Excel campaign overrides the fallback per row and is preserved in preview and records", () => {
  const rows = [
    {...payload.rows[0], Campaña:" gpon "},
    {Nombres:"Ana",Apellidos:"Lopez",DNI:"87654321",Campaña:"ruc20"},
    {Nombres:"Luis",Apellidos:"Vera",DNI:"12345670",Campaña:""}
  ];
  const result = prepareStaffingImport({...payload,rows},[],[]);
  const expected = ["GPON","RUC 20","RUC 10"];
  assert.deepEqual(result.staffing.map(row => row.tipoGestionRuc),expected);
  assert.deepEqual(result.users.map(row => row.campaign),expected);
  assert.deepEqual(result.preview.map(row => row.campaign),expected);
  assert.equal(prepareStaffingImport({...payload,campaign:"",rows:rows.slice(0,2)},[],[]).added,2);
  assert.throws(() => prepareStaffingImport({...payload,rows:[{...rows[0],Campaña:"Inválida"}]},[],[]),/Fila 2/);
});

test("analyst import requires staffing permission and access to the destination platform", () => {
  const analyst = {rol:"analista",staffingAccess:true,platformAccess:["entel_b2b"]};
  assert.equal(canImportStaffingForPlatform(analyst,"entel_b2b"),true);
  assert.equal(canImportStaffingForPlatform(analyst,"culqi_bcp"),false);
  assert.equal(canImportStaffingForPlatform({...analyst,staffingAccess:false},"entel_b2b"),false);
  assert.equal(canImportStaffingForPlatform({...analyst,rol:"supervisor"},"entel_b2b"),false);
  assert.equal(canImportStaffingForPlatform({rol:"admin"},"culqi_bcp"),true);
});

test("Culqi uses its destination platform and defaults the campaign when Excel leaves it empty", () => {
  const result = prepareStaffingImport({...payload,platformId:"culqi_bcp",campaign:""},[],[]);
  assert.equal(result.users[0].campaign,"Culqi");
  assert.equal(result.staffing[0].campaign,"Culqi");
  assert.deepEqual(result.users[0].platformAccess,["culqi_bcp"]);
});

test("Excel cannot provision manual roles", () => {
  for (const Perfil of ["Analista","Formador","Supervisor","Administrador"]) {
    assert.throws(() => prepareStaffingImport({...payload,rows:[{...payload.rows[0],Perfil}]},[],[]),/perfil/);
  }
});
