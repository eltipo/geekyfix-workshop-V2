const fs = require('fs');

let content = fs.readFileSync('src/components/ClientsList.tsx', 'utf8');

// Remove appMode from props
content = content.replace(/appMode,\n/g, '');
content = content.replace(/appMode: "workshop" \| "project",\n/g, '');

// Fix typeFilter state init
content = content.replace(/useState<"all" \| "workshop" \| "project">\(appMode\)/g, 'useState<"all" | "workshop" | "project">("all")');

// Remove useEffect appMode
content = content.replace(/  useEffect\(\(\) => \{\n    setTypeFilter\(appMode\);\n  \}, \[appMode\]\);\n/g, '');

// Update clientType check
content = content.replace(/const clientType = client.type === "project" \|\| \(client.type as any\) === "projects" \? "project" : "workshop";/g, 'const hasProject = client.services?.projects; const hasWorkshop = client.services?.workshop;');
content = content.replace(/if \(typeFilter !== 'all' && clientType !== typeFilter\) return false;/g, `if (typeFilter === 'project' && !hasProject) return false;
      if (typeFilter === 'workshop' && !hasWorkshop) return false;`);

// Fix handleCloneClient
content = content.replace(/const isCurrentlyWorkshop = client.type === 'workshop' \|\| !client.type;/g, 'const isCurrentlyWorkshop = client.services?.workshop;');
content = content.replace(/const newType: 'workshop' \| 'project' = isCurrentlyWorkshop \? 'project' : 'workshop';\n    const \{ id, ...clientData \} = client;\n    const clonedClient: Partial<Client> = \{\n      ...clientData,\n      type: newType,\n    \};/g, `const { id, ...clientData } = client;
    const clonedClient: Partial<Client> = {
      ...clientData,
      services: {
        workshop: !isCurrentlyWorkshop,
        projects: isCurrentlyWorkshop
      }
    };`);

content = content.replace(/type: c.type \|\| appMode,/g, 'services: c.services || { workshop: true, projects: false },');

content = content.replace(/ClientForm \n          appMode=\{appMode\}/g, 'ClientForm \n          ');

content = content.replace(/appMode === 'project' \? "Proyectos" : "Equipos"/g, '"Equipos / Proyectos"');
content = content.replace(/appMode === 'project' \? <Folder size=\{18\} \/> : <Monitor size=\{18\} \/>/g, '<Folder size={18} />');
content = content.replace(/appMode === 'project' \? 'Proyectos' : 'Equipos'/g, 'client.services?.projects ? "Proyectos" : "Equipos"');
content = content.replace(/appMode === 'project' \? <Folder size=\{20\} \/> : <Monitor size=\{20\} \/>/g, 'client.services?.projects ? <Folder size={20} /> : <Monitor size={20} />');

content = content.replace(/client.type === 'workshop' \? 'Proyectos' : 'Workshop'/g, 'client.services?.workshop ? "Proyectos" : "Workshop"');

content = content.replace(/appMode: "workshop" \| "project";/g, '');

content = content.replace(/appMode={appMode}/g, '');

fs.writeFileSync('src/components/ClientsList.tsx', content);

let formContent = fs.readFileSync('src/components/ClientsList.tsx', 'utf8');

formContent = formContent.replace(/type: initialData\?\.type \|\| appMode,/g, '');
formContent = formContent.replace(/<div className="space-y-2">\n\s*<label className="block text-xs font-bold text-gray-500 uppercase">Tipo de Cliente<\/label>[\s\S]*?<\/select>\n\s*<\/div>/, `<div className="space-y-2">
            <label className="block text-xs font-bold text-gray-500 uppercase">Servicios Activos</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={formData.services?.workshop} onChange={(e) => setFormData({...formData, services: {...formData.services, workshop: e.target.checked}})} />
                Taller
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={formData.services?.projects} onChange={(e) => setFormData({...formData, services: {...formData.services, projects: e.target.checked}})} />
                Proyectos
              </label>
            </div>
          </div>`);

formContent = formContent.replace(/const \[formData, setFormData\] = useState\(\{[\s\S]*?photoURL: initialData\?\.photoURL \|\| "",\n  \}\);/, `const [formData, setFormData] = useState({
    firstName: initialData?.firstName || "",
    lastName: initialData?.lastName || "",
    whatsapp: initialData?.whatsapp || "",
    email: initialData?.email || "",
    address: initialData?.address || "",
    photoURL: initialData?.photoURL || "",
    services: initialData?.services || { workshop: true, projects: false },
  });`);

fs.writeFileSync('src/components/ClientsList.tsx', formContent);
